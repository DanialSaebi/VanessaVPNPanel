#include "db.hpp"
#include <chrono>
#include <fcntl.h>
#include <poll.h>
#include <set>
#include <signal.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <thread>
#include <unistd.h>
using namespace std::chrono_literals;
namespace {
volatile sig_atomic_t stopping = 0;
void stop(int) { stopping = 1; }
using Jobs = std::set<pid_t>;
void start(Jobs &jobs, const string &name, std::vector<string> args) {
    std::vector<char *> argv;
    for (auto &s : args)
        argv.push_back(s.data());
    argv.push_back(nullptr);
    int pipefd[2];
    if (pipe2(pipefd, O_CLOEXEC))
        throw std::runtime_error("pipe");
    auto logger = fork();
    if (!logger) {
        dup2(pipefd[0], STDIN_FILENO);
        execlp("gawk", "gawk", "-v", ("source=" + name).c_str(), "-f", "/opt/events.awk", nullptr);
        _exit(127);
    }
    if (logger < 0)
        throw std::runtime_error("logger");
    jobs.insert(logger);
    auto pid = fork();
    if (!pid) {
        dup2(pipefd[1], STDOUT_FILENO);
        dup2(pipefd[1], STDERR_FILENO);
        execvp(argv[0], argv.data());
        _exit(127);
    }
    close(pipefd[0]);
    close(pipefd[1]);
    if (pid < 0)
        throw std::runtime_error("fork");
    jobs.insert(pid);
}
void terminate(Jobs &jobs) {
    for (auto pid : jobs)
        kill(pid, SIGTERM);
    for (int i = 0; i < 60 && !jobs.empty(); i++) {
        for (auto it = jobs.begin(); it != jobs.end();) {
            if (waitpid(*it, nullptr, WNOHANG) > 0)
                it = jobs.erase(it);
            else
                ++it;
        }
        if (!jobs.empty())
            std::this_thread::sleep_for(100ms);
    }
    for (auto pid : jobs) {
        kill(pid, SIGKILL);
        waitpid(pid, nullptr, 0);
    }
    jobs.clear();
}
// A live panel socket holds the pause. A crash closes it, so a stale path cannot
// leave the gateway offline. A restarted supervisor also checks before binding.
void pauseForRestore(Jobs &vpn) {
    sockaddr_un addr{};
    addr.sun_family = AF_UNIX;
    snprintf(addr.sun_path, sizeof(addr.sun_path), "/data/restore.sock");
    if (access(addr.sun_path, F_OK) != 0)
        return;
    int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (fd < 0)
        return;
    if (connect(fd, reinterpret_cast<sockaddr *>(&addr), sizeof(addr)) == 0) {
        terminate(vpn);
        std::ifstream ports("/data/ports");
        for (int port; ports >> port;)
            unlink(("/data/status-" + std::to_string(port) + ".log").c_str());
        if (send(fd, "paused\n", 7, MSG_NOSIGNAL) == 7) {
            pollfd watch{fd, POLLIN, 0};
            while (!stopping) {
                int result = poll(&watch, 1, 500);
                if (result > 0 || (result < 0 && errno != EINTR))
                    break;
            }
        }
    }
    close(fd);
}
void listeners(Jobs &jobs) {
    std::ifstream mapping("/data/public-ports");
    int count = 0;
    for (int port, external; mapping >> port >> external;) {
        if (port < 8443 || port > 8450 || external < 1 || external > 65535 || ++count > 8)
            throw std::runtime_error("invalid port");
        auto slot = std::to_string(port), control = "/data/control-" + slot + ".sock",
             status = "/data/status-" + slot + ".log";
        unlink(control.c_str());
        unlink(status.c_str());
        start(jobs, "VPN TCP " + std::to_string(external),
              {"openvpn",
               "--config",
               "/opt/ovpn-server.conf",
               "--config",
               "/data/options.conf",
               "--dev",
               "tun" + std::to_string(port - 8443),
               "--port",
               slot,
               "--setenv",
               "VPN_PORT",
               slot,
               "--server",
               "10." + std::to_string(14 + port - 8443) + ".0.0",
               "255.255.255.0",
               "--management",
               control,
               "unix",
               "--status",
               status,
               "3"});
    }
    if (!count)
        throw std::runtime_error("no listeners");
}
} // namespace
int supervise() {
    signal(SIGTERM, stop);
    signal(SIGINT, stop);
    Jobs proxy, vpn, scheduled;
    auto launch = [&]() { start(proxy, "Xray", {"xray", "run", "-c", "/data/current.json"}); };
    try {
        auto pid = fork();
        if (!pid) {
            execl("/opt/vpn", "vpn", "worker", nullptr);
            _exit(127);
        }
        if (pid < 0)
            throw std::runtime_error("worker");
        scheduled.insert(pid);
        launch();
        while (!stopping) {
            pauseForRestore(vpn);
            if (stopping)
                break;
            const auto child = waitpid(-1, nullptr, WNOHANG);
            if (child > 0 && (proxy.erase(child) || vpn.erase(child) || scheduled.erase(child)))
                throw std::runtime_error("service stopped");
            if (rename("/data/reload", "/data/reloading") == 0) {
                string mode;
                std::ifstream("/data/reloading") >> mode;
                unlink("/data/reloading");
                terminate(proxy);
                launch();
                if (mode == "all")
                    terminate(vpn);
            }
            if (vpn.empty())
                listeners(vpn);
            std::this_thread::sleep_for(1s);
        }
    } catch (...) {
        std::cerr << "Gateway process stopped unexpectedly\n";
    }
    terminate(vpn);
    terminate(proxy);
    terminate(scheduled);
    return stopping ? 0 : 1;
}

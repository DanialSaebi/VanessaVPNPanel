#include "db.hpp"
#include <charconv>
#include <chrono>
#include <ctime>
#include <map>
#include <sstream>
#include <sys/socket.h>
#include <sys/un.h>
#include <thread>
#include <unistd.h>
using namespace std::chrono_literals;
static void disconnect(int port, const string &name) {
    sockaddr_un addr{};
    addr.sun_family = AF_UNIX;
    snprintf(addr.sun_path, sizeof(addr.sun_path), "/data/control-%d.sock", port);
    int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (fd < 0)
        return;
    timeval timeout{1, 0};
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof(timeout));
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
    if (connect(fd, reinterpret_cast<sockaddr *>(&addr), sizeof(addr)) == 0) {
        string cmd = "kill " + name + "\nquit\n";
        send(fd, cmd.data(), cmd.size(), MSG_NOSIGNAL);
        // Drain the management greeting and command reply before closing.
        char reply[1024];
        for (int i = 0; i < 8 && recv(fd, reply, sizeof(reply), 0) > 0; ++i) {
        }
    }
    close(fd);
}
static bool enforce(Database &db) {
    std::map<string, long long> usage;
    std::ifstream ports("/data/ports");
    std::vector<int> active;
    for (int port; ports >> port;) {
        if (port < 8443 || port > 8450)
            continue;
        active.push_back(port);
        std::ifstream status("/data/status-" + std::to_string(port) + ".log");
        string line;
        for (int i = 0; i < 3; i++)
            getline(status, line);
        while (getline(status, line) && line != "ROUTING TABLE") {
            std::istringstream row(line);
            string name, ip, rx, tx;
            if (getline(row, name, ',') && validName(name) && getline(row, ip, ',') &&
                getline(row, rx, ',') && getline(row, tx, ',')) {
                usage[name] += std::stoll(rx) + std::stoll(tx);
            }
        }
    }
    if (usage.empty())
        return false;
    string names = "{";
    for (const auto &item : usage)
        names += item.first + ",";
    names.back() = '}';
    auto rows = db.query("select username,vol_limit,vol_used,expire_ts from users where ports<>'' "
                         "and username=any($1::text[])",
                         {names});
    for (int i = 0; i < PQntuples(rows.get()); i++) {
        auto get = [&](int col) { return std::stoll(PQgetvalue(rows.get(), i, col)); };
        string name = PQgetvalue(rows.get(), i, 0);
        if ((!get(1) || usage.at(name) < get(1) - get(2)) && (!get(3) || get(3) > time(nullptr)))
            usage.erase(name);
    }
    for (const auto &item : usage)
        for (auto port : active)
            disconnect(port, item.first);
    return true;
}
static void counters() {
    std::ifstream input("/proc/net/dev");
    unsigned long long rx = 0, tx = 0;
    for (string line; getline(input, line);) {
        const auto colon = line.find(':');
        if (colon == string::npos || line.substr(0, colon).find("tun") == string::npos)
            continue;
        std::istringstream row(line.substr(colon + 1));
        unsigned long long received, sent, skip;
        if (row >> received >> skip >> skip >> skip >> skip >> skip >> skip >> skip >> sent) {
            rx += received;
            tx += sent;
        }
    }
    std::ofstream out("/data/gateway-sample.tmp");
    out << time(nullptr) << ' ' << rx << ' ' << tx;
    out.close();
    if (out)
        rename("/data/gateway-sample.tmp", "/data/gateway-sample");
}
void worker() {
    Database db;
    bool failed = false;
    for (;;) {
        bool active = false;
        try {
            counters();
            active = enforce(db);
            failed = false;
        } catch (...) {
            if (!failed)
                std::cerr << "Quota check failed\n";
            failed = true;
        }
        std::this_thread::sleep_for(active ? 4s : 8s);
    }
}

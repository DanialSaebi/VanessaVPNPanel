#include "db.hpp"
#include <cstdlib>
#include <ctime>
#include <openssl/crypto.h>
#include <openssl/sha.h>
#include <sys/stat.h>
#include <unistd.h>
static string env(const char *key, string fallback = "") {
    auto p = getenv(key);
    return p && *p ? p : fallback;
}
static string hash(const string &password, const string &stored) {
    if (stored.starts_with("$6$")) {
        const auto *value = crypt(password.c_str(), stored.c_str());
        return value ? value : "";
    }
    unsigned char digest[32];
    SHA256(reinterpret_cast<const unsigned char *>(password.data()), password.size(), digest);
    string output;
    const char *hex = "0123456789abcdef";
    for (auto c : digest) {
        output += hex[c >> 4];
        output += hex[c & 15];
    }
    return output;
}
int supervise();
int main(int argc, char **argv) try {
    if (argc < 2)
        return 1;
    string op = argv[1];
    if (op == "supervise")
        return supervise();
    if (op == "health") {
        std::ifstream ports("/data/ports");
        int count = 0;
        for (int port; ports >> port;) {
            if (access(("/data/control-" + std::to_string(port) + ".sock").c_str(), F_OK) != 0)
                return 1;
            struct stat status {};
            if (stat(("/data/status-" + std::to_string(port) + ".log").c_str(), &status) != 0 ||
                status.st_size == 0 || time(nullptr) - status.st_mtime > 15)
                return 1;
            ++count;
        }
        return count == 0;
    }
    if (op == "worker") {
        worker();
        return 0;
    }
    Database db;
    auto name = env("username", env("common_name")), port = env("VPN_PORT", "8443");
    if (port.size() != 4 || port < "8443" || port > "8450" ||
        port.find_first_not_of("0123456789") != string::npos)
        return 1;
    if (op == "auth" && argc == 3) {
        std::ifstream input(argv[2]);
        string pw;
        if (!getline(input, name) || !getline(input, pw) || !validName(name) || pw.empty() ||
            pw.size() > 256 || pw.find('\0') != string::npos)
            return 1;
        auto rows = db.query(
            "select pass from users where username=$1 and $2=any(string_to_array(ports,','))",
            {name, port});
        if (!PQntuples(rows.get()))
            return 1;
        string stored = PQgetvalue(rows.get(), 0, 0), computed = hash(pw, stored);
        return stored.empty() || computed.size() != stored.size() ||
               CRYPTO_memcmp(stored.data(), computed.data(), stored.size()) != 0;
    }
    if (!validName(name))
        return 1;
    if (op == "connect") {
        auto rows = db.query(R"(update users set last_connect=$2::bigint,last_ip=$3,
 activated_ts=case when duration_days>0 and activated_ts=0 then $2::bigint else activated_ts end,
 expire_ts=case when duration_days>0 and activated_ts=0 then $2::bigint+duration_days::bigint*86400 else expire_ts end
 where username=$1 and (expire_ts=0 or expire_ts>$2::bigint) and (vol_limit=0 or vol_used<vol_limit)
 and $4=any(string_to_array(ports,',')) returning 1)",
                             {name, std::to_string(time(nullptr)), env("untrusted_ip"), port});
        return PQntuples(rows.get()) != 1;
    }
    if (op == "disconnect") {
        db.query("update users set vol_used=vol_used+$2::bigint+$3::bigint,last_disconnect=$4 "
                 "where username=$1 returning 1",
                 {name, env("bytes_received", "0"), env("bytes_sent", "0"),
                  std::to_string(time(nullptr))});
        return 0;
    }
    return 1;
} catch (...) {
    std::cerr << "VPN database operation failed\n";
    return 1;
}

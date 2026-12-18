#pragma once
#include <fstream>
#include <iostream>
#include <libpq-fe.h>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
using std::string;
using Result = std::unique_ptr<PGresult, decltype(&PQclear)>;
class Database {
    std::unique_ptr<PGconn, decltype(&PQfinish)> db{nullptr, PQfinish};

  public:
    Result query(const char *sql, std::vector<string> args = {}) {
        if (!db || PQstatus(db.get()) != CONNECTION_OK)
            db.reset(PQconnectdb("host=/var/run/postgresql user=root dbname=vanessa "
                                 "connect_timeout=3 options='-c statement_timeout=5000'"));
        if (!db || PQstatus(db.get()) != CONNECTION_OK)
            throw std::runtime_error("database unavailable");
        std::vector<const char *> values;
        for (auto &arg : args)
            values.push_back(arg.c_str());
        Result result(
            PQexecParams(db.get(), sql, values.size(), nullptr, values.data(), nullptr, nullptr, 0),
            PQclear);
        if (!result || PQresultStatus(result.get()) != PGRES_TUPLES_OK)
            throw std::runtime_error("query failed");
        return result;
    }
};
inline bool validName(const string &s) {
    return !s.empty() && s.size() <= 32 &&
           s.find_first_not_of(
               "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") == string::npos;
}
void worker();

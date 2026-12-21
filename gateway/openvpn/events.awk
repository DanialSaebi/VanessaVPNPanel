# Never print raw peer addresses, destinations, or credentials.
function event(level, message,    now, line) {
    now = systime()
    line = level " | " source " | " message
    if (level != "INFO" && now == last[line]) return
    last[line] = now
    print strftime("%Y-%m-%d %H:%M:%S", now), "|", line
    fflush()
}
source == "HTTPS" {
    if (/serving initial configuration/) event("INFO","Gateway ready")
    else if (/certificate obtained successfully/) event("INFO","Certificate issued")
    else if (/HTTP\/[23] skipped/) next
    else if (/"level":"error"|"level":"fatal"|^Error:/) {
        if (/certificate|acme/) event("ERROR","Certificate request failed. Check DNS, certificate and ACME ports")
        else if (/dial tcp|upstream/) event("ERROR","Panel unreachable")
        else event("ERROR","Gateway error. Check Caddy configuration")
    }
    else if (/"level":"warn"/) event("WARN","HTTPS gateway warning")
    next
}
source == "Xray" {
    if (/Xray .* started/) event("INFO", "Proxy ready")
    else if (/Failed to start|\[Fatal\]/) event("ERROR", "Startup failed. Check current.json")
    else if (/\[Error\]|\[Warning\]/) {
        level = /\[Error\]/ ? "ERROR" : "WARN"
        if (/timeout/) event(level, "Connection timed out")
        else if (/refused/) event(level, "Connection refused")
        else if (/lookup|DNS/) event(level, "DNS lookup failed")
        else if (/certificate|TLS/) event(level, "TLS verification failed")
        else event(level, "Proxy connection failed")
    }
    next
}
/Initialization Sequence Completed/ {event("INFO","Listener ready"); next}
/MULTI: primary virtual IP/ {event("INFO","Client connected");next}
/client-instance exiting/ {event("INFO","Client disconnected");next}
/Username.password verification failed|username.password verification failed|AUTH_FAILED/ {event("WARN","Sign-in rejected");next}
/client-connect script failed/ {event("WARN","Client access denied");next}
/TLS key negotiation failed/ {event("WARN","Handshake timed out");next}
/VERIFY ERROR/ {event("WARN","Certificate rejected");next}
/Inactivity timeout/ {event("WARN","Client timed out");next}
/Cannot open TUN/ {event("ERROR","Tunnel device unavailable");next}
/Address already in use/ {event("ERROR","Listener port in use");next}
/Options error/ {event("ERROR","Invalid OpenVPN configuration");next}
/SIGTERM\[hard/ {event("INFO","Listener stopped");next}
/Note: --cipher is not set|WARNING:.*script-security/ {next}
/WARNING: --topology net30/ {event("WARN","Legacy net30 topology. Plan migration to subnet");next}
/WARNING:/ {event("WARN","OpenVPN warning");next}
/ERROR|[Ee]rror:|fatal error|Cannot |failed/ {event("ERROR","VPN operation failed");next}

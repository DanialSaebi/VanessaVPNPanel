ARG BASE=node:24-alpine3.23@sha256:5628fc5dfc8988bba1d56977ef27a39c4d42e3f33f6cf59c207e19e1379c8b35
FROM docker.io/library/caddy@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS caddy
FROM ${BASE} AS compiler
COPY build/packages.sh /tmp/
RUN sh /tmp/packages.sh compiler
COPY gateway/native/ /src/
RUN g++ -I/usr/include/postgresql -std=c++20 -O2 -Wall -Wextra -Werror -s /src/*.cpp -lpq -lcrypto -o /vpn
FROM ${BASE} AS modules
WORKDIR /app
COPY package*.json ./
RUN for registry in https://registry.npmjs.org https://registry.npmmirror.com; do npm ci --omit=dev --ignore-scripts --no-audit --no-fund --registry="$registry" && exit 0; done; exit 1
FROM ${BASE}
COPY build/packages.sh /tmp/
RUN sh /tmp/packages.sh vpn
COPY gateway/openvpn/ /opt/
RUN chmod +x /opt/entrypoint.sh && openssl dhparam -dsaparam -out /opt/dhparam.pem 2048
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=compiler /vpn /opt/vpn
COPY --from=modules /app/node_modules /node_modules
COPY gateway/proxy/Caddyfile /etc/caddy/Caddyfile
COPY gateway/proxy/edge.sh gateway/openvpn/events.awk /
COPY shared/*.mjs /shared/
COPY panel/ /panel/
COPY xray VERSION /
COPY data/inbounds.json data/iran-ip.txt data/iran-sites.txt /defaults/
COPY server/compose-hashes server/*.mjs server/*.sh shared/*.mjs docker-compose.yml VERSION menu.sh up.sh /bundle/
RUN ln -s /xray /usr/local/bin/xray && chmod 755 /xray && { echo "set -- --compose $(cat /VERSION)"; cat /bundle/menu.sh; } > /bundle/connect.sh
ENTRYPOINT []
CMD ["node", "--disable-warning=ExperimentalWarning", "/panel/main.mjs"]

ARG REGISTRY=docker.io
FROM docker.io/library/caddy@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS caddy
FROM ${REGISTRY}/library/python:3.12.16-alpine3.25@sha256:bc21b0346f531d55bcf3759f1f03df668fa0f0ba6bb1f5fa50f395f9dd680ea7
COPY build/packages.sh build/requirements.txt /tmp/
RUN sh /tmp/packages.sh panel && sh /tmp/packages.sh vpn
COPY gateway/openvpn/ /opt/
RUN chmod +x /opt/entrypoint.sh /opt/scripts/*.sh && openssl dhparam -dsaparam -out /opt/dhparam.pem 2048
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY gateway/proxy/Caddyfile /etc/caddy/Caddyfile
COPY gateway/proxy/edge.sh gateway/openvpn/events.awk /
COPY panel/ /panel/
COPY shared/ /shared/
COPY xray VERSION /
COPY data/inbounds.json data/iran-ip.txt data/iran-sites.txt /defaults/
COPY server/*.py server/*.sh shared/*.py docker-compose.yml VERSION menu.sh up.sh /bundle/
RUN ln -s /xray /usr/local/bin/xray && chmod 755 /xray && { echo "set -- --compose $(cat /VERSION)"; cat /bundle/menu.sh; } > /bundle/connect.sh
CMD ["python", "-u", "-m", "panel"]

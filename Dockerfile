ARG REGISTRY=docker.io
FROM ${REGISTRY}/library/alpine:3.20.10@sha256:d9e853e87e55526f6b2917df91a2115c36dd7c696a35be12163d44e6e2a4b6bc

COPY packages.sh /tmp/
RUN sh /tmp/packages.sh vpn \
    && openssl dhparam -out /opt/dhparam.pem 2048

COPY xray /usr/local/bin/xray
COPY files/ /opt/
RUN chmod +x /opt/entrypoint.sh /opt/scripts/*.sh
ENTRYPOINT ["/opt/entrypoint.sh"]

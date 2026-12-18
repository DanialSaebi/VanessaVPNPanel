# VanessaVPN

پنل مدیریت OpenVPN با کاربران، اشتراک، محدودیت مصرف و مسیریابی Xray.

OpenVPN panel with users, subscriptions, traffic limits and Xray routing.

![Dashboard](docs/dashboard.png)

## نصب | Install

روی لینوکس x86_64 با Docker Compose، پایتون ۳٫۹ یا جدیدتر، Git، curl و TUN اجرا کنید. دامنه را به سرور وصل کنید و پورت ۸۰ و پورت‌های انتخابی را باز کنید.

Use Linux x86_64 with Docker Compose, Python 3.9+, Git, curl and TUN. Point your domain to the server. Open TCP 80 and the ports you choose.

```sh
git clone https://github.com/DanialSaebi/VanessaVPNPanel.git /opt/openvpn-chain
cd /opt/openvpn-chain
python3 install.py
```

با نام کاربری `admin` و رمز موقت ترمینال وارد شوید. اگر مرحلهٔ VLESS را رد کنید، ترافیک تا افزودن خروجی مسدود می‌ماند.

Sign in as `admin` with the temporary password printed in the terminal. If you skip VLESS, traffic stays blocked until you add an outbound.

## به‌روزرسانی | Update

از تنظیمات و دیتابیس نسخهٔ پشتیبان می‌گیرد. اتصال‌های VPN موقتاً قطع می‌شوند.

Backs up settings and the database. VPN connections briefly disconnect.

```sh
src=$(mktemp -d)
git clone --depth 1 https://github.com/DanialSaebi/VanessaVPNPanel.git "$src" &&
sh "$src/update.sh" /opt/openvpn-chain
```

## بیلد و لاگ | Build and logs

```sh
cd /opt/openvpn-chain
docker compose up -d --build
docker compose logs -f --tail 50
```

فایل‌های `.env` و پوشه‌های `data` و `tls` را خصوصی نگه دارید. لینک اشتراک کامل شامل رمز VPN است.

Keep `.env`, `data` and `tls` private. Full subscription links grant access to the VPN password.

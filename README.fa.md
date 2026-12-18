# VanessaVPNPanel

[English](README.md)

پنل مدیریت OpenVPN با کنترل حجم و زمان، لینک اشتراک و مسیریابی Xray.

## نصب

یک سرور لینوکسی x86_64 با Docker Compose نسخهٔ ۲، Git و TUN لازم است. دامنه را به سرور وصل کنید. پورت ۸۰، پورت پنل و هشت پورت متوالی VPN را برای TCP باز کنید. دستورات زیر را با کاربر root اجرا کنید.

```sh
git clone https://github.com/DanialSaebi/VanessaVPNPanel.git /opt/VanessaVPNPanel
cd /opt/VanessaVPNPanel
sh install.sh
```

نصاب Python و curl را بررسی می‌کند و در توزیع‌های پشتیبانی‌شده در صورت نیاز نصب می‌کند. با نام کاربری `admin` و رمز موقت ترمینال وارد پنل شوید.

اگر مرحلهٔ VLESS را رد کنید، مسیر پیش‌فرض تا افزودن خروجی مسدود می‌ماند.

## مسیریابی

گروه‌های دامنه را در **Domain groups** ویرایش کنید. در **Routing table** از قسمت **Match** گروه و سپس خروجی را انتخاب کنید. قوانین اختصاصی را بالاتر از **All traffic** قرار دهید.

## به‌روزرسانی

اسکریپت از تنظیمات و دیتابیس نسخهٔ پشتیبان می‌گیرد. اتصال‌های VPN برای مدت کوتاهی قطع می‌شوند.

```sh
src=$(mktemp -d)
git clone --depth 1 https://github.com/DanialSaebi/VanessaVPNPanel.git "$src" &&
sh "$src/update.sh" /opt/VanessaVPNPanel
```

## بیلد و لاگ

```sh
cd /opt/VanessaVPNPanel
sh build.sh && docker compose up -d --no-build --pull never
docker compose logs -f --tail 50
```

بیلد به‌ترتیب داکر هاب، ابرآروان، لیارا و Docker.ir را امتحان می‌کند. برای تغییر ترتیب، آدرس‌ها را با فاصله در متغیر `VANESSA_REGISTRIES` بگذارید.

فایل `.env` و پوشه‌های `data` و `tls` را خصوصی نگه دارید. لینک اشتراک کامل امکان مشاهدهٔ رمز VPN را می‌دهد.

# VanessaVPNPanel

[English](README.md)

پنل مدیریت OpenVPN با کنترل حجم و زمان، لینک اشتراک و مسیریابی Xray.

## نصب

روی سرور خام Debian 12/13 یا Ubuntu 22.04/24.04 با معماری x86_64 و TUN فعال، دستور زیر را با کاربر root اجرا کنید. دامنه را به سرور وصل کنید و پورت ۸۰، پورت پنل و هشت پورت متوالی VPN را برای TCP باز کنید.

```sh
apt-get -o Acquire::Retries=3 update && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y git ca-certificates && git clone --depth 1 https://github.com/DanialSaebi/VanessaVPNPanel.git /opt/VanessaVPNPanel && sh /opt/VanessaVPNPanel/install.sh
```

این دستور Git، Python، curl، Docker و Compose را در صورت نیاز نصب می‌کند و ویزارد ترمینال را باز می‌کند. اگر پیش از نصب از ویزارد خارج شدید، با `sh /opt/VanessaVPNPanel/install.sh` دوباره آن را اجرا کنید.

برای تکمیل مراحل در پنل، با نام کاربری `admin` و رمز موقت ترمینال وارد شوید.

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

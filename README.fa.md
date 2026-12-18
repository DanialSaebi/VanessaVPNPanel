# VanessaVPNPanel

[English](README.md)

پنل مدیریت OpenVPN با کنترل حجم و زمان، لینک اشتراک و مسیریابی Xray.

## نصب

پیشنهاد ما **Ubuntu 26.04 LTS** یا **Debian 13** با معماری x86_64 و TUN فعال است. دامنه را به سرور وصل کنید و پورت ۸۰، پورت پنل و هشت پورت متوالی VPN را برای TCP باز کنید.

روی سرور خام با کاربر root در ترمینال اجرا کنید.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/get.sh | sh
```

اگر curl نصب نیست، ابتدا `apt-get update && apt-get install -y curl ca-certificates` را اجرا کنید.

اسکریپت Git را نصب می‌کند، پروژه را در `/opt/VanessaVPNPanel` می‌گیرد و بعد از آماده‌سازی Python، Docker، Compose و Buildx ویزارد ترمینال را باز می‌کند. برای ادامهٔ نصب نیمه‌کاره، `sh /opt/VanessaVPNPanel/install.sh` را اجرا کنید.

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

# VanessaVPNPanel

[English](README.md)

پنل مدیریت OpenVPN با کنترل حجم و زمان، لینک اشتراک و مسیریابی Xray.

## نصب

پیشنهاد ما **Ubuntu 26.04 LTS** یا **Debian 13** با معماری x86_64 و TUN فعال است. دامنه را به سرور وصل کنید و پورت ۸۰، پورت پنل و هشت پورت متوالی VPN را برای TCP باز کنید.

دستورها را در ترمینال اجرا کنید. نصب، آپدیت و حذف برای کاربران غیرروت خودکار از `sudo` استفاده می‌کنند. اگر دسترسی sudo ندارید، با root وارد شوید.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/refs/heads/main/get.sh | sh
```

اگر curl نصب نیست، ابتدا `sudo apt-get update && sudo apt-get install -y curl ca-certificates` را اجرا کنید. با کاربر root، کلمهٔ `sudo` را حذف کنید.

اسکریپت Git را نصب می‌کند، پروژه را در `/opt/VanessaVPNPanel` می‌گیرد و بعد از آماده‌سازی Python، Docker، Compose و Buildx ویزارد ترمینال را باز می‌کند. برای ادامهٔ نصب نیمه‌کاره، `sh /opt/VanessaVPNPanel/install.sh` را اجرا کنید.

برای تکمیل مراحل در پنل، با نام کاربری `admin` و رمز موقت ترمینال وارد شوید.

اگر مرحلهٔ VLESS را رد کنید، مسیر پیش‌فرض تا افزودن خروجی مسدود می‌ماند.

## مسیریابی

گروه‌های دامنه را در **Domain groups** ویرایش کنید. در **Routing table** از قسمت **Match** گروه و سپس خروجی را انتخاب کنید. قوانین اختصاصی را بالاتر از **All traffic** قرار دهید.

## به‌روزرسانی

اگر پنل در `/opt/VanessaVPNPanel` نصب شده، این دستور را اجرا کنید.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/refs/heads/main/up.sh | sh
```

کاربران، حجم مصرف‌شده، تنظیمات و گواهی‌ها حفظ می‌شوند. اسکریپت پیش از جایگزینی فایل‌های برنامه، از دیتابیس و تنظیمات پشتیبان می‌گیرد و مسیر آن را نمایش می‌دهد. هنگام راه‌اندازی مجدد کانتینرها، اتصال‌های VPN برای مدت کوتاهی قطع می‌شوند.

## حذف کامل

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/remove.sh | sh
```

این دستور کانتینرها، شبکه و ایمیج‌های اختصاصی پنل و پوشهٔ `/opt/VanessaVPNPanel` را همراه با کاربران، تنظیمات و گواهی‌ها حذف می‌کند. خود Docker روی سرور می‌ماند.

اسکریپت بک‌آپ‌های شناخته‌شدهٔ آپدیت در پوشهٔ خانگی root و خروجی‌های ZIP پنل در `/opt` را فهرست می‌کند. برای نگه داشتن آن‌ها Enter بزنید یا برای حذفشان `y` وارد کنید. در پرسش آخر حذف پنل را تأیید کنید. بک‌آپ جدیدی ساخته نمی‌شود.

## بیلد و لاگ

```sh
cd /opt/VanessaVPNPanel
sh build.sh && docker compose up -d --no-build --pull never
docker compose logs -f --tail 50
```

بیلد به‌ترتیب داکر هاب، ابرآروان، لیارا و Docker.ir را امتحان می‌کند. برای تغییر ترتیب، آدرس‌ها را با فاصله در متغیر `VANESSA_REGISTRIES` بگذارید.

فایل `.env` و پوشه‌های `data` و `tls` را خصوصی نگه دارید. لینک اشتراک کامل امکان مشاهدهٔ رمز VPN را می‌دهد.

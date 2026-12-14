# คู่มือติดตั้งระบบรายงานหุ้น Auto ขึ้นมือถือ (LINE OA + Telegram + Dashboard)

ระบบนี้ออกแบบให้ทำงาน **บนคลาวด์ (GitHub Actions) ฟรี 100%** ไม่ต้องเปิดคอมพิวเตอร์ทิ้งไว้ และไม่ต้องเขียนโค้ดเอง

---

## ภาพรวมการทำงานอัตโนมัติ (วันจันทร์–ศุกร์)
- **รอบเช้า 07:00 น. (อังคาร–เสาร์ ตามเวลาไทย):** สรุปหลังตลาดสหรัฐฯ ปิด (`NVDA, TSM, WDC, MSFT, GOOGL, SNDK, MGOL` + `S&P 500, Nasdaq`)
- **รอบเย็น 17:30 น. (จันทร์–ศุกร์ ตามเวลาไทย):** สรุปหลังตลาดหุ้นไทยปิด (`GULF` + `SET Index` + ค่าเงินบาท)
- ส่งแจ้งเตือนเข้าทั้ง **LINE OA** (การ์ดสรุปปัดซ้าย-ขวาได้) และ **Telegram Bot** พร้อมอัปเดตหน้าเว็บ **Dashboard มือถือ** อัตโนมัติ

---

## ขั้นตอนที่ 1: เตรียม Token สำหรับส่งเข้า Telegram (ใช้เวลา ~2 นาที)
1. เปิดแอป **Telegram** ค้นหา `@BotFather` แล้วกด **Start**
2. พิมพ์ `/newbot` -> ตั้งชื่อบอท (เช่น `My Stock Brief`) -> ตั้ง username ลงท้ายด้วย `bot` (เช่น `my_stock_brief_bot`)
3. คัดลอก **HTTP API Token** เก็บไว้ -> นี่คือค่า **`TELEGRAM_BOT_TOKEN`**
4. เปิดแชตกับบอทตัวใหม่ที่คุณเพิ่งสร้าง แล้วกด **Start** (หรือพิมพ์ `hi`)
5. หา Chat ID ของคุณโดยค้นหาบอทชื่อ `@userinfobot` แล้วกด Start ระบบจะตอบตัวเลข `Id: ...` กลับมา -> นี่คือค่า **`TELEGRAM_CHAT_ID`**

---

## ขั้นตอนที่ 2: เตรียม Token สำหรับส่งเข้า LINE OA (ใช้เวลา ~5 นาที)
> **หมายเหตุ:** LINE OA แพ็กเกจ Free ส่ง Push Message ได้ **300 ข้อความ/เดือน** (ระบบนี้ส่งวันละ 2 รอบ ประมาณ 44 ครั้ง/เดือน จึงใช้ฟรีได้สบาย)

1. เข้าเว็บ [LINE Developers Console](https://developers.line.biz/console/) และล็อกอินด้วยบัญชี LINE ของคุณ
2. สร้าง **Provider** ใหม่ (ตั้งชื่ออะไรก็ได้ เช่น `PersonalFinance`)
3. กด **Create a Messaging API channel** กรอกชื่อบอท (เช่น `Stock Brief`) และรายละเอียดให้ครบ
4. เมื่อสร้างเสร็จ เข้าไปที่แท็บ **Basic settings**:
   - เลื่อนลงไปล่างสุดที่หัวข้อ **Your user ID** คัดลอกรหัสขึ้นต้นด้วย `U...` เก็บไว้ -> นี่คือค่า **`LINE_USER_ID`**
5. เข้าไปที่แท็บ **Messaging API**:
   - สแกน QR Code เพื่อ **แอดเพื่อน LINE OA** ของคุณเองไว้ก่อน
   - กดปิด **Auto-reply messages** (ถ้าไม่อยากให้บอทตอบข้อความอัตโนมัติเวลาทัก)
   - เลื่อนลงไปล่างสุดที่ **Channel access token (long-lived)** กด **Issue** แล้วคัดลอก Token ยาว ๆ เก็บไว้ -> นี่คือค่า **`LINE_CHANNEL_ACCESS_TOKEN`**

---

## ขั้นตอนที่ 3: อัปโหลดไฟล์ขึ้น GitHub (ทำผ่านหน้าเว็บได้เลย ไม่ต้องใช้ Git ในเครื่อง)
1. สมัครหรือล็อกอิน [GitHub.com](https://github.com)
2. กดเครื่องหมาย **`+`** มุมขวาบน -> **New repository**
   - ตั้งชื่อ เช่น `stock-auto-brief`
   - เลือก **Private** (แนะนำเพื่อความเป็นส่วนตัว) หรือ **Public** *(หมายเหตุ: ถ้าใช้ GitHub Free plan และอยากเปิด GitHub Pages เว็บ Dashboard แบบฟรี แนะนำตั้งเป็น Public หรือใช้แค่ LINE/Telegram อย่างเดียวสำหรับ Private)*
   - กด **Create repository**
3. กดลิงก์ **uploading an existing file** แล้วลาก **ไฟล์และโฟลเดอร์ทั้งหมดที่อยู่ข้างในโฟลเดอร์ `stock-auto-brief/`** ขึ้นไป (ตรวจให้แน่ใจว่าโฟลเดอร์ `.github/workflows/daily-market-brief.yml` ถูกอัปโหลดขึ้นไปด้วย) แล้วกด **Commit changes**

> **เคล็ดลับ:** ถ้าลากผ่านหน้าเว็บแล้วโฟลเดอร์ซ่อนที่ขึ้นต้นด้วยจุด (`.github`) ไม่ติดไป สามารถใช้โปรแกรม **GitHub Desktop** (ลากวางแล้วกด Publish ได้ครบทุกไฟล์) หรือกดสร้างไฟล์ใหม่ผ่านเว็บที่ path `.github/workflows/daily-market-brief.yml` แล้ววางเนื้อหาลงไปก็ได้ครับ

---

## ขั้นตอนที่ 4: เปิดหน้าเว็บ Dashboard มือถือ (ทำเสริมได้ ฟรี)
1. ในหน้า GitHub Repository ของคุณ ไปที่ **Settings** -> เมนูซ้าย **Pages**
2. ตรง **Build and deployment** -> **Source** เลือก `Deploy from a branch`
3. ตรง **Branch** เลือก `main` และโฟลเดอร์เลือก **`/docs`** แล้วกด **Save**
4. รอ 1–2 นาที จะได้ลิงก์เว็บ เช่น `https://<username>.github.io/stock-auto-brief/` -> เก็บไว้เป็นค่า **`DASHBOARD_URL`** (เปิดในมือถือแล้วกด "เพิ่มไปยังหน้าจอหลัก" เพื่อใช้เหมือนแอปได้)

---

## ขั้นตอนที่ 5: ใส่ Secret Keys และทดสอบรันครั้งแรก
1. ในหน้า GitHub Repository ไปที่ **Settings** -> เมนูซ้าย **Secrets and variables** -> **Actions**
2. กด **New repository secret** เพื่อเพิ่มค่าที่เตรียมไว้ทีละตัว:
   - `TELEGRAM_BOT_TOKEN` *(ค่าจากขั้นที่ 1)*
   - `TELEGRAM_CHAT_ID` *(ค่าจากขั้นที่ 1)*
   - `LINE_CHANNEL_ACCESS_TOKEN` *(ค่าจากขั้นที่ 2)*
   - `LINE_USER_ID` *(ค่าจากขั้นที่ 2)*
   - `DASHBOARD_URL` *(ใส่ลิงก์ GitHub Pages ถ้าเปิดใช้ในขั้นที่ 4)*
   - `GEMINI_API_KEY` *(ไม่บังคับ — ถ้าอยากให้ Gemini สรุปข่าวเพิ่ม ขอคีย์ฟรีได้ที่ [Google AI Studio](https://aistudio.google.com/apikey))*
3. ไปที่แท็บ **Actions** ด้านบน -> คลิกเลือก **Daily Market & Portfolio Auto Brief**
4. กดปุ่ม **Run workflow** -> เลือก `all` -> กด **Run workflow** สีเขียว
5. รอประมาณ 30–60 วินาที ข้อความจะเด้งเข้าทั้ง **LINE OA** และ **Telegram** ของคุณทันที! หลังจากนั้นระบบจะทำงานอัตโนมัติทุกวันทำการตามเวลา 07:00 น. และ 17:30 น. โดยไม่ต้องทำอะไรเพิ่ม

---

## วิธีปรับแต่งรายชื่อหุ้นหรือโซนราคาซื้อผ่านมือถือ
1. เปิดแอปหรือเว็บ GitHub ไปที่ไฟล์ `config/portfolio.json`
2. กดไอคอนรูปดินสอ (**Edit**) แก้ไขราคา `min`/`max` ของโซนแบ่งไม้ หรือเพิ่ม/ลบชื่อหุ้นได้ทันที
3. กด **Commit changes** ระบบจะใช้ค่าใหม่ในรอบถัดไปอัตโนมัติ

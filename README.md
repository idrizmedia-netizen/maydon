# Maydon: sport yangiliklari sayti

Next.js 15 + Tailwind CSS. Maqolalar admin paneldan qo'shiladi (`/admin`), o'rnatiladigan ilova (PWA) sifatida ishlaydi.

## 1. Kompyuterda ishga tushirish

Node.js 20+ kerak.

```bash
npm install
npm run dev
```

- Sayt: `http://localhost:3000`
- Admin panel: `http://localhost:3000/admin`
- Kirish faqat Google orqali (7-bo'limga qarang) - kompyuterda sinash uchun ham
  GOOGLE_CLIENT_ID/SECRET kerak bo'ladi.

Kompyuterda baza sozlash shart emas: maqolalar `.data/store.json` fayliga saqlanadi (bu fayl GitHub'ga yuklanmaydi).

> PWA (ilova sifatida o'rnatish) `npm run dev`da ishlamaydi. Uni tekshirish uchun `npm run build`, keyin `npm start`.

## 2. Papkalar tuzilishi

```
app/                      sahifalar
  admin/                  admin panel (kirish, ro'yxat, yangi va tahrirlash)
  api/admin/upload/       rasm yuklash
  api/img/[id]/           yuklangan rasmni ko'rsatish
  manifest.ts             ilova ma'lumotlari (PWA)
components/               header, kartochkalar, admin formalari
  admin/                  admin formasi va rasm yuklagich
lib/config.ts             sayt nomi va sport bo'limlari
lib/kv.ts                 ma'lumotlar ombori (Upstash Redis yoki lokal fayl), atomik amallar
lib/rate-limit.ts         tezlik cheklovi (kirish, ro'yxatdan o'tish, fikr, rasm yuklash)
lib/games.ts              o'yinlar (kun bo'yicha)
lib/football-data.ts      football-data.org'dan futbol o'yinlari
lib/thesportsdb.ts        TheSportsDB'dan Superliga, Yevropa Ligasi, tennis, boks
lib/sports-api.ts         ligalar ro'yxati va API-Sports (MMA)
lib/auth.ts               admin kirish tizimi
lib/seed.ts               7 ta namuna maqola
middleware.ts             /admin ni Google orqali kirgan adminga cheklaydi
public/sw.js              service worker (ilova va oflayn rejim)
public/offline.html       internet yo'qligida ko'rsatiladigan sahifa
public/icons/             ilova ikonkalari
public/brand/             logotiplar (PNG va SVG)
```

## 3. Admin panel

`/admin` manzilida:

- **Yangi maqola**: sport bo'limini tanlaysiz (Futbol, Boks, Kurash, Tennis, MMA, Boshqa sport), turini (Yangilik yoki Maqola), sarlavha, matn va rasm.
- **Rasm**: muqova rasmi va matn ichiga rasm qo'shish. Katta rasmlar brauzerning o'zida avtomatik kichraytiriladi.
- **Qoralama**: belgilansa, maqola saytda ko'rinmaydi.
- **Asosiy**: belgilansa, bosh sahifada katta panelda chiqadi.
- Har bir maqolani tahrirlash, qoralamaga o'tkazish va o'chirish mumkin.

Namuna maqolalarni ham shu yerdan o'chirasiz.

Yangi sport bo'limi qo'shish uchun `lib/config.ts` dagi `categories` ro'yxatiga yangi qator qo'shing.

## 4. GitHub'ga yuklash

```bash
git init
git add .
git commit -m "Maydon"
git branch -M main
git remote add origin https://github.com/SIZNING_NOMINGIZ/maydon.git
git push -u origin main
```

Avval `.gitignore` fayli borligini tekshiring.

## 5. Vercel'ga chiqarish

1. vercel.com'da **Add New → Project**, GitHub'dagi repozitoriyani tanlang, **Deploy**.
2. **Settings → Environment Variables** ga quyidagilarni qo'shing:

| Nomi | Qiymati |
|---|---|
| `AUTH_SECRET` | Uzun tasodifiy matn (kamida 16 belgi). Yaratish: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `NEXT_PUBLIC_SITE_URL` | Saytingiz manzili, masalan `https://maydon.vercel.app` |

`AUTH_SECRET`siz admin panelga kirib bo'lmaydi. Bu ataylab qilingan: kalit koddan ochiq bo'lmasligi uchun.

## 6. Upstash Redis ulash (maqolalarni saqlash uchun)

Vercel serverida fayl yozib bo'lmaydi, shuning uchun maqolalar bazada saqlanadi. Baza bepul.

1. Vercel'da loyihangizni oching, **Storage** bo'limiga kiring.
2. **Upstash (Redis)** ni tanlab, yangi baza yarating va loyihaga ulang. Vercel `KV_REST_API_URL` va `KV_REST_API_TOKEN` o'zgaruvchilarini o'zi qo'shadi.
3. **Deployments** bo'limidan oxirgi deployni **Redeploy** qiling.

Agar Vercel orqali emas, to'g'ridan-to'g'ri upstash.com'da baza yaratsangiz, "REST URL" va "REST Token" qiymatlarini shu ikki nom bilan o'zingiz qo'shing.

Ulanmagan bo'lsa, admin panelning yuqorida qizil ogohlantirish chiqadi.

## 7. Google bilan kirish (majburiy)

Admin panelga kirishning yagona yo'li — Google hisobi. Faqat bitta email'ga ruxsat beriladi
(standart: `idrizmedia@gmail.com`).

1. [console.cloud.google.com](https://console.cloud.google.com) → **APIs & Services → Credentials** →
   **Create Credentials → OAuth client ID → Web application** (yoki Firebase'da Authentication →
   Sign-in method → Google'ni yoqsangiz, shu client avtomatik yaratiladi).
2. **Authorized redirect URIs** ga qo'shing: `https://SAYTINGIZ.vercel.app/api/auth/google/callback`
   (kompyuterda sinash uchun `http://localhost:3000/api/auth/google/callback` ham qo'shing).
3. Yaratilgan **Client ID** va **Client secret**'ni Vercel'da **Settings → Environment Variables**
   ga qo'shing: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
4. Agar admin email `idrizmedia@gmail.com`dan farq qilsa, `ADMIN_GOOGLE_EMAIL` o'zgaruvchisini ham qo'shing.
5. Qayta deploy qiling. Login sahifasida "Google bilan kirish" tugmasi paydo bo'ladi.

Bu uchtasi o'rnatilmaguncha (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`) admin panelga
hech kim kira olmaydi.

## 8. Ilova sifatida o'rnatish (PWA)

- **Android / Chrome / Edge:** sarlavhadagi "Ilovani o'rnatish" tugmasi chiqadi. Bossangiz, Maydon ilovasi telefon yoki kompyuterga o'rnatiladi.
- **iPhone / iPad:** Safari'da "Ulashish" → "Bosh ekranga qo'shish".

O'rnatilgan ilova to'liq ekranda ochiladi. Avval ochilgan sahifalar internetsiz ham ochiladi, boshqalari uchun "Internet yo'q" sahifasi chiqadi.

PWA faqat HTTPS'da ishlaydi. Vercel manzili avtomatik HTTPS.

## 9. Logotiplar

- `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`: brauzer belgisi
- `public/icons/`: ilova ikonkalari (192, 512 va maskable)
- `public/og.png`: Telegram/Facebook'da ulashganda ko'rinadigan rasm
- `public/brand/`: logotiplar (oq va qora matnli PNG, belgi SVG)

Nomni o'zgartirmoqchi bo'lsangiz: `lib/config.ts` (`name`) va logotip rasmlari.

## 10. O'yinlar uchun tashqi manbalar

O'yinlar admin paneldagi **Bugungi o'yinlar** sahifasidan qo'lda kiritiladi yoki "Avtomatik yuklash" tugmalari bilan
tashqi API'lardan olinadi. API'lar faqat admin tugmani bosganda chaqiriladi, tashrifchi sahifani ochganda emas
(tashrifchi faqat o'z bazangizdagi tayyor ma'lumotni ko'radi). Qaysi manba ulanganini admin sahifasining yuqorisida ko'rasiz.

| Manba | Nimani beradi | Env o'zgaruvchi | Narx |
|---|---|---|---|
| [football-data.org](https://www.football-data.org/client/register) | Premier Liga, La Liga, Seriya A, Bundesliga, Ligue 1, Chempionlar Ligasi | `FOOTBALL_DATA_TOKEN` | bepul (10 so'rov/daqiqa) |
| [TheSportsDB](https://www.thesportsdb.com) | O'zbekiston Superligasi, Yevropa Ligasi, tennis, boks, jamoa logotiplari | `THESPORTSDB_KEY` (ixtiyoriy, bo'lmasa ochiq test kaliti) | bepul |
| [API-Sports](https://dashboard.api-football.com) (MMA) | MMA janglari | `API_SPORTS_KEY` | bepul reja bor, MMA uchun alohida faollashtiriladi |

### Liga jadvallari va natijalar arxivi

Har bir futbol ligasining sahifasi bor: `/oyinlar/ligalar/<liga>` (masalan `/oyinlar/ligalar/serie-a`). Unda **Jadval**,
**Natijalar** (o'tgan o'yinlar, bazada saqlanadi) va **Kelgusi o'yinlar** ko'rinadi. Jamoa logotiplari football-data.org'ning
o'zidan keladi (aniq, nom bo'yicha qidirilmaydi).

Ma'lumotni to'ldirish:
1. **Bir marta:** admin paneldagi "📊 Jadval va mavsum natijalari" tugmalarini bosing (har tugma 2 ta so'rov; daqiqasiga 10 ta limit bor, 4-5 tadan keyin 1 daqiqa kuting).
2. **Har kuni avtomatik:** `vercel.json` dagi cron `/api/cron/ligalar` ni har kuni 03:00 (Toshkent) da chaqiradi: bitta so'rovda hamma ligalarning oxirgi 3 kun / kelgusi 7 kun o'yinlarini va har liga jadvalini yangilaydi.
   Buning ishlashi uchun Vercel'da `CRON_SECRET` o'zgaruvchisini qo'shing (istalgan uzun tasodifiy matn) va qayta deploy qiling.
3. Kunlik "Avtomatik yuklash" tugmalari ham o'yinlarni natijalar arxiviga yozadi.

O'zbekiston Superligasi va Yevropa Ligasi uchun (football-data.org bermaydi) jadval yo'q; natijalar admin kunlik yuklagan o'yinlardan yig'iladi.

## 11. Eski ma'lumotlarni ko'chirish

Izohlar, o'yinlar va maqolalar indeksi endi atomik (Redis hash/set) formatda saqlanadi. Eski yozuvlar sahifalar
ochilganda o'zi ko'chadi. Hammasini birdaniga ko'chirish uchun admin paneldagi **Ma'lumotlarni yangilash**
sahifasidagi tugmani bir marta bosing.

## 12. Xavfsizlik

- Kirish, ro'yxatdan o'tish, fikr yozish va rasm yuklash tezlik bilan cheklangan (baza ulangan bo'lsa).
- Avatar sifatida faqat foydalanuvchining o'zi yuklagan rasmni qo'yish mumkin.
- Ko'rishlar soni: bir tashrifchi bir maqolani 30 daqiqada bir marta sanaydi, botlar sanalmaydi.

## Muammolar

- **Admin'ga kirib bo'lmayapti, "AUTH_SECRET" xatosi:** 5-bo'limdagi `AUTH_SECRET` qo'shilmagan yoki qo'shgandan keyin qayta deploy qilinmagan.
- **"Ma'lumotlar bazasi ulanmagan":** 6-bo'lim.
- **Saqlangan maqola saytda ko'rinmayapti:** 1-2 daqiqa kuting va sahifani yangilang (Ctrl+F5).
- **Ilova eski holatda ko'rinyapti:** `public/sw.js` ichidagi `VERSION` raqamini oshiring.

# Katalogdan mahsulot topish

Qidiruv lotin/kirill, kamera sinonimlari va keng tarqalgan Hikvision/NeoCam yozilishlarini tushunadi. Modeldagi tinish belgisi va bo‘shliq e’tiborga olinmaydi; raqamdagi xato boshqa modelga taxminan almashtirilmaydi. Aniq model yuqorida turadi. Yozayotganda eng ko‘pi 7 ta rasm/model/narx taklifi chiqadi; klaviatura bilan tanlash, Enter va Escape ishlaydi.

Katalog ichida brend va aniq narx chegaralari bor. Kamera uchun MP, Wi-Fi, PoE, joylashuv; DVR/NVR uchun kanal va PoE portlari; xotira uchun TB filtrlari faqat admin tekshirgan texnik qiymatlar asosida chiqadi. Noma’lum qiymat Yo‘q emas, texnik filtr tanlanganda u natijaga kirmaydi. Boshqa kategoriya/brend bo‘limiga o‘tilganda oldingi filtrlar tozalanadi.

Joylashuv admin mahsulot tahriridagi texnik ma’lumotlarga qo‘shildi. Eski mahsulotlarga texnik xususiyat taxminan yozilmaydi.

Kategoriya tuzatish `catalog_classification_20261127_v2` belgisiga ko‘ra bir marta ishlaydi. Tavsifdagi mos qurilmalar o‘rniga mahsulotning nom/modeli tekshiriladi. Noaniq mahsulot avtomatik taxmin qilinmaydi. Eski/yangi kategoriya va mahsulot IDlari settings belgisida saqlanadi. Narx, qoldiq, rasm va o‘chirilganlik o‘zgarmaydi. Keyingi qo‘lda kategoriya tahriri restartda qayta yozilmaydi.

Admin Mahsulotlar bo‘limida 1–100 ta mahsulotni belgilab, faol kategoriyaga birgalikda ko‘chira oladi. Tanlov sahifalar orasida saqlanadi. Operatsiya tranzaksiyada: bittasi o‘chirilgan yoki mavjud bo‘lmasa hech biri ko‘chmaydi. Har mahsulot uchun audit yozuvi bor. Worker/head_worker ruxsati yo‘q; mahsulot boshqarish huquqi talab qilinadi.

Tekshiruv: `node --test tests/*.test.js`. `catalog-discovery.test.js` qidiruv, filtr sanog‘i, noma’lum/false farqi, SQLite/PostgreSQL migratsiyasi va guruhlab ko‘chirish atomarligini tekshiradi. Mahalliy brauzerda taklifdan mahsulot ochish, texnik filtr, 390px ko‘rinish va admin kategoriya saqlashi tekshirildi.

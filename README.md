# LOW Social

LOW, siyah ve mor neon kimliğine sahip sosyal sohbet uygulamasının mobil başlangıç projesidir.

## Teknoloji
- React Native + Expo
- Supabase Auth ve PostgreSQL
- iOS ve Android hedefleri

## Kurulum
1. Node.js kurulu bir bilgisayarda bu depoyu klonla.
2. `.env.example` dosyasını `.env` olarak kopyala.
3. Supabase publishable key değerini `EXPO_PUBLIC_SUPABASE_ANON_KEY` alanına yaz.
4. Terminalde `npm install` ve ardından `npx expo install --fix` çalıştır.
5. `npx expo start` ile geliştirme sunucusunu başlat.

## Önemli
- `.env` dosyasını GitHub'a yükleme.
- Supabase secret/service_role anahtarını mobil uygulamaya kesinlikle koyma.
- Bu depo ilk kaynak iskeletidir; henüz derlenmiş, cihazda test edilmiş veya mağazaya gönderilmiş değildir.
- E-posta doğrulama yönlendirmesi, şifre sıfırlama, profil düzenleme, arkadaşlık, mesajlaşma, sesli/görüntülü oda ve moderasyon sonraki aşamalarda tamamlanacaktır.
- Gerçek ses/görüntü aktarımı için ayrıca LiveKit veya WebRTC altyapısı kurulmalıdır.

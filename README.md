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
- E-posta doğrulama yönlendirmesi, şifre sıfırlama, profil düzenleme, profil fotoğrafı yükleme ve temel arkadaş arama/istek akışı kaynak koduna eklendi; cihazda uçtan uca test henüz yapılmadı. Mesajlaşma, sesli/görüntülü oda ve moderasyon sonraki aşamalardadır.
- Gerçek ses/görüntü aktarımı için ayrıca LiveKit veya WebRTC altyapısı kurulmalıdır.

## Supabase Auth redirect setup

The mobile app uses the deep-link callback `low://auth/callback` for signup confirmation and password recovery.

In the Supabase Dashboard for the LOW Social project:

1. Open **Authentication → URL Configuration**.
2. Add `low://auth/callback` under **Additional Redirect URLs** and save.
3. Under **Authentication → Providers → Email**, keep email confirmation enabled if you want new users to verify their email before signing in.
4. Check that the confirmation and password recovery email templates use the supplied redirect URL (the app passes it as `emailRedirectTo` / `redirectTo`).

A native development or production build is required to verify that the `low://` link opens the installed app. A code upload alone does not prove the email flow works on a device.

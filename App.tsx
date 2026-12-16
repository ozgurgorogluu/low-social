import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { StatusBar } from "expo-status-bar";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./src/supabase";

const AUTH_REDIRECT_URL = "low://auth/callback";

type ScreenMode = "signin" | "signup" | "forgot" | "reset";
type Profile = { username: string | null; display_name: string; bio: string; country_code: string };

function getAuthParams(url: string) {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search);
  const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  hashParams.forEach((value, key) => params.set(key, value));
  return params;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<ScreenMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [profile, setProfile] = useState<Profile>({ username: "", display_name: "", bio: "", country_code: "TR" });
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    let active = true;

    const handleAuthUrl = async (url: string) => {
      try {
        const params = getAuthParams(url);
        const errorDescription = params.get("error_description") || params.get("error");
        if (errorDescription) {
          Alert.alert("Bağlantı açılamadı", errorDescription);
          return;
        }

        const tokenHash = params.get("token_hash");
        const type = params.get("type");
        if (tokenHash && (type === "signup" || type === "recovery" || type === "email")) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type
          });
          if (error) throw error;
          if (type === "recovery") {
            setMode("reset");
            Alert.alert("E-posta doğrulandı", "Şimdi yeni şifreni belirleyebilirsin.");
          } else {
            setMode("signin");
            Alert.alert("E-posta doğrulandı", "LOW hesabın doğrulandı. Hoş geldin!");
          }
          return;
        }

        const accessToken = params.get("access_token");
        const refreshToken = params.get("refresh_token");
        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken
          });
          if (error) throw error;
          if (type === "recovery") setMode("reset");
        }
      } catch (error) {
        Alert.alert("Doğrulama başarısız", error instanceof Error ? error.message : "Bağlantı geçersiz veya süresi dolmuş.");
      }
    };

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) Alert.alert("Oturum açılamadı", error.message);
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === "PASSWORD_RECOVERY") setMode("reset");
      setLoading(false);
    });

    Linking.getInitialURL().then((url) => {
      if (url) void handleAuthUrl(url);
    });
    const linkSubscription = Linking.addEventListener("url", ({ url }) => {
      void handleAuthUrl(url);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      linkSubscription.remove();
    };
  }, []);


  useEffect(() => {
    if (!session?.user.id) return;
    let cancelled = false;
    setProfileLoading(true);
    supabase.from("profiles")
      .select("username, display_name, bio, country_code")
      .eq("id", session.user.id)
      .single()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (data) setProfile({
          username: data.username ?? "",
          display_name: data.display_name ?? "",
          bio: data.bio ?? "",
          country_code: data.country_code ?? "TR"
        });
        if (error && error.code !== "PGRST116") Alert.alert("Profil yüklenemedi", error.message);
        setProfileLoading(false);
      });
    return () => { cancelled = true; };
  }, [session?.user.id]);

  const saveProfile = async () => {
    if (!session?.user.id) return;
    const cleanUsername = profile.username?.trim().toLowerCase() ?? "";
    if (cleanUsername && !/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername)) {
      Alert.alert("Kullanıcı adı", "Kullanıcı adı 3-24 karakter olmalı; harf, rakam ve alt çizgi kullan.");
      return;
    }
    if (profile.bio.length > 160) {
      Alert.alert("Hakkımda", "Açıklama en fazla 160 karakter olabilir.");
      return;
    }
    setProfileBusy(true);
    try {
      const { error } = await supabase.from("profiles").update({
        username: cleanUsername || null,
        display_name: profile.display_name.trim() || "LOW User",
        bio: profile.bio.trim(),
        country_code: profile.country_code.trim().toUpperCase() || "TR",
        updated_at: new Date().toISOString()
      }).eq("id", session.user.id);
      if (error) throw error;
      setProfile(current => ({ ...current, username: cleanUsername }));
      Alert.alert("Profil kaydedildi", "Profil bilgilerin güncellendi.");
    } catch (error) {
      Alert.alert("Kaydedilemedi", error instanceof Error ? error.message : "Bir hata oluştu. Kullanıcı adı daha önce alınmış olabilir.");
    } finally {
      setProfileBusy(false);
    }
  };

  const submit = async () => {
    if (!email.trim()) {
      Alert.alert("E-posta gerekli", "Lütfen e-posta adresini gir.");
      return;
    }
    if (mode !== "forgot" && password.length < 8) {
      Alert.alert("Şifre", "Şifre en az 8 karakter olmalı.");
      return;
    }
    if (mode === "signup" && !/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
      Alert.alert("Kullanıcı adı", "Kullanıcı adı 3-24 karakter olmalı; harf, rakam ve alt çizgi kullanabilirsin.");
      return;
    }

    setBusy(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            emailRedirectTo: AUTH_REDIRECT_URL,
            data: {
              username: username.trim().toLowerCase(),
              display_name: displayName.trim() || username.trim()
            }
          }
        });
        if (error) throw error;
        if (!data.session) {
          Alert.alert("E-postanı doğrula", "LOW hesabını etkinleştirmek için e-postana gönderdiğimiz doğrulama bağlantısına dokun.");
        } else {
          Alert.alert("Hoş geldin", "LOW hesabın oluşturuldu.");
        }
      } else if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password
        });
        if (error) throw error;
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: AUTH_REDIRECT_URL
        });
        if (error) throw error;
        Alert.alert("E-posta gönderildi", "Şifre yenileme bağlantısını e-posta kutunda kontrol et.");
        setMode("signin");
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        Alert.alert("Şifren güncellendi", "Yeni şifrenle LOW'a giriş yapabilirsin.");
        setMode("signin");
        setPassword("");
      }
    } catch (error) {
      Alert.alert("İşlem tamamlanamadı", error instanceof Error ? error.message : "Bir hata oluştu.");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) Alert.alert("Çıkış yapılamadı", error.message);
  };

  const title = mode === "signin" ? "Tekrar hoş geldin"
    : mode === "signup" ? "LOW'a katıl"
    : mode === "forgot" ? "Şifremi unuttum"
    : "Yeni şifre belirle";
  const subtitle = mode === "signin" ? "Sohbete kaldığın yerden devam et."
    : mode === "signup" ? "Kendi LOW hesabını oluştur."
    : mode === "forgot" ? "Sana güvenli bir şifre yenileme bağlantısı gönderelim."
    : "Hesabın için yeni bir şifre oluştur.";

  if (loading) {
    return <SafeAreaView style={styles.loading}><ActivityIndicator color="#C084FC" size="large" /></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.logoWrap}>
            <Text style={styles.logo}>L<Text style={styles.logoAccent}>O</Text>W</Text>
            <Text style={styles.tagline}>CONNECT BEYOND</Text>
          </View>
          {session && mode !== "reset" ? (
            <View style={styles.panel}>
              <Text style={styles.heading}>Profilim</Text>
              <Text style={styles.muted}>{session.user.email}</Text>
              {profileLoading ? <ActivityIndicator color="#C084FC" /> : <>
                <Text style={styles.fieldLabel}>Kullanıcı adı</Text>
                <TextInput style={styles.input} placeholder="kullanici_adi" placeholderTextColor="#77718B" autoCapitalize="none" value={profile.username ?? ""} onChangeText={value => setProfile(current => ({ ...current, username: value }))} />
                <Text style={styles.fieldLabel}>Görünen ad</Text>
                <TextInput style={styles.input} placeholder="Adın" placeholderTextColor="#77718B" value={profile.display_name} onChangeText={value => setProfile(current => ({ ...current, display_name: value }))} />
                <Text style={styles.fieldLabel}>Hakkımda (160 karakter)</Text>
                <TextInput style={[styles.input, styles.bioInput]} placeholder="Kendinden kısaca bahset..." placeholderTextColor="#77718B" multiline maxLength={160} value={profile.bio} onChangeText={value => setProfile(current => ({ ...current, bio: value }))} />
                <Text style={styles.fieldLabel}>Ülke kodu</Text>
                <TextInput style={styles.input} placeholder="TR" placeholderTextColor="#77718B" autoCapitalize="characters" maxLength={2} value={profile.country_code} onChangeText={value => setProfile(current => ({ ...current, country_code: value }))} />
                <TouchableOpacity style={styles.primaryButton} onPress={saveProfile} disabled={profileBusy}>
                  {profileBusy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Profili kaydet</Text>}
                </TouchableOpacity>
              </>}
              <TouchableOpacity style={styles.secondaryButton} onPress={signOut}>
                <Text style={styles.secondaryText}>Çıkış yap</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.panel}>
              <Text style={styles.heading}>{title}</Text>
              <Text style={styles.muted}>{subtitle}</Text>
              {mode === "signup" && <>
                <TextInput style={styles.input} placeholder="Kullanıcı adı" placeholderTextColor="#77718B" autoCapitalize="none" value={username} onChangeText={setUsername} />
                <TextInput style={styles.input} placeholder="Görünen ad (isteğe bağlı)" placeholderTextColor="#77718B" value={displayName} onChangeText={setDisplayName} />
              </>}
              {mode !== "reset" && (
                <TextInput style={styles.input} placeholder="E-posta" placeholderTextColor="#77718B" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
              )}
              {mode !== "forgot" && (
                <TextInput style={styles.input} placeholder={mode === "reset" ? "Yeni şifre (en az 8 karakter)" : "Şifre (en az 8 karakter)"} placeholderTextColor="#77718B" secureTextEntry value={password} onChangeText={setPassword} />
              )}
              <TouchableOpacity style={styles.primaryButton} onPress={submit} disabled={busy}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>
                  {mode === "signin" ? "Giriş yap" : mode === "signup" ? "Hesap oluştur" : mode === "forgot" ? "Bağlantı gönder" : "Şifreyi güncelle"}
                </Text>}
              </TouchableOpacity>
              {mode === "signin" && (
                <TouchableOpacity onPress={() => setMode("forgot")} style={styles.switchButton}>
                  <Text style={styles.switchText}>Şifremi unuttum</Text>
                </TouchableOpacity>
              )}
              {mode !== "signin" && mode !== "reset" && (
                <TouchableOpacity onPress={() => setMode("signin")} style={styles.switchButton}>
                  <Text style={styles.switchText}>Giriş ekranına dön</Text>
                </TouchableOpacity>
              )}
              {mode === "signin" || mode === "signup" ? (
                <TouchableOpacity onPress={() => setMode(mode === "signin" ? "signup" : "signin")} style={styles.switchButton}>
                  <Text style={styles.switchText}>{mode === "signin" ? "Hesabın yok mu? Kayıt ol" : "Zaten hesabın var mı? Giriş yap"}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
          <Text style={styles.footer}>LOW SOCIAL • İLK SÜRÜM</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: "#090611" },
  loading: { flex: 1, backgroundColor: "#090611", alignItems: "center", justifyContent: "center" },
  container: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 40 },
  logoWrap: { alignItems: "center", marginBottom: 42 },
  logo: { color: "#FFFFFF", fontSize: 66, fontWeight: "900", letterSpacing: 8 },
  logoAccent: { color: "#B45CFF" },
  tagline: { color: "#A78BFA", fontSize: 11, letterSpacing: 5, marginTop: 5 },
  panel: { backgroundColor: "#151020", borderColor: "#35234F", borderWidth: 1, borderRadius: 24, padding: 22 },
  heading: { color: "#FFFFFF", fontSize: 25, fontWeight: "800", marginBottom: 8 },
  muted: { color: "#A9A1B8", fontSize: 14, marginBottom: 20 },
  info: { color: "#D6D0E2", fontSize: 15, lineHeight: 23, marginVertical: 14 },
  fieldLabel: { color: "#C4B5FD", fontSize: 12, fontWeight: "700", marginBottom: 7, marginTop: 5 },
  bioInput: { minHeight: 90, textAlignVertical: "top" },
  input: { backgroundColor: "#0D0916", borderWidth: 1, borderColor: "#3B2B51", color: "#FFFFFF", borderRadius: 13, paddingHorizontal: 15, paddingVertical: 15, marginBottom: 12, fontSize: 15 },
  primaryButton: { backgroundColor: "#8B35D6", borderRadius: 14, paddingVertical: 16, alignItems: "center", marginTop: 8 },
  primaryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  secondaryButton: { borderColor: "#A855F7", borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 12 },
  secondaryText: { color: "#D8B4FE", fontWeight: "700" },
  switchButton: { alignItems: "center", paddingVertical: 14 },
  switchText: { color: "#C084FC", fontSize: 14, fontWeight: "600" },
  footer: { color: "#655B73", textAlign: "center", fontSize: 10, letterSpacing: 2, marginTop: 32 }
});

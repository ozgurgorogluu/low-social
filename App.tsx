import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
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

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const submit = async () => {
    if (!email.trim() || password.length < 8) {
      Alert.alert("Bilgileri kontrol et", "E-posta gir ve en az 8 karakterli şifre kullan.");
      return;
    }
    if (mode === "signup" && !/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
      Alert.alert("Kullanıcı adı", "Kullanıcı adı 3-24 karakter olmalı; harf, rakam ve alt çizgi kullanabilirsin.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: {
              username: username.trim().toLowerCase(),
              display_name: displayName.trim() || username.trim()
            }
          }
        });
        if (error) throw error;
        if (!data.session) {
          Alert.alert("E-postanı kontrol et", "Kayıt isteğin alındı. E-posta doğrulaması gerekiyorsa gelen kutunu kontrol et.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password
        });
        if (error) throw error;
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
          {session ? (
            <View style={styles.panel}>
              <Text style={styles.heading}>LOW'a hoş geldin</Text>
              <Text style={styles.muted}>{session.user.email}</Text>
              <Text style={styles.info}>Hesabınla giriş yaptın. Profil, arkadaşlar ve sohbet ekranlarını sıradaki adımda ekleyeceğiz.</Text>
              <TouchableOpacity style={styles.secondaryButton} onPress={signOut}>
                <Text style={styles.secondaryText}>Çıkış yap</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.panel}>
              <Text style={styles.heading}>{mode === "signin" ? "Tekrar hoş geldin" : "LOW'a katıl"}</Text>
              <Text style={styles.muted}>{mode === "signin" ? "Sohbete kaldığın yerden devam et." : "Kendi LOW hesabını oluştur."}</Text>
              {mode === "signup" && <>
                <TextInput style={styles.input} placeholder="Kullanıcı adı" placeholderTextColor="#77718B" autoCapitalize="none" value={username} onChangeText={setUsername} />
                <TextInput style={styles.input} placeholder="Görünen ad (isteğe bağlı)" placeholderTextColor="#77718B" value={displayName} onChangeText={setDisplayName} />
              </>}
              <TextInput style={styles.input} placeholder="E-posta" placeholderTextColor="#77718B" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
              <TextInput style={styles.input} placeholder="Şifre (en az 8 karakter)" placeholderTextColor="#77718B" secureTextEntry value={password} onChangeText={setPassword} />
              <TouchableOpacity style={styles.primaryButton} onPress={submit} disabled={busy}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{mode === "signin" ? "Giriş yap" : "Hesap oluştur"}</Text>}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setMode(mode === "signin" ? "signup" : "signin")} style={styles.switchButton}>
                <Text style={styles.switchText}>{mode === "signin" ? "Hesabın yok mu? Kayıt ol" : "Zaten hesabın var mı? Giriş yap"}</Text>
              </TouchableOpacity>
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
  input: { backgroundColor: "#0D0916", borderWidth: 1, borderColor: "#3B2B51", color: "#FFFFFF", borderRadius: 13, paddingHorizontal: 15, paddingVertical: 15, marginBottom: 12, fontSize: 15 },
  primaryButton: { backgroundColor: "#8B35D6", borderRadius: 14, paddingVertical: 16, alignItems: "center", marginTop: 8 },
  primaryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  secondaryButton: { borderColor: "#A855F7", borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 12 },
  secondaryText: { color: "#D8B4FE", fontWeight: "700" },
  switchButton: { alignItems: "center", paddingVertical: 18 },
  switchText: { color: "#C084FC", fontSize: 14, fontWeight: "600" },
  footer: { color: "#655B73", textAlign: "center", fontSize: 10, letterSpacing: 2, marginTop: 32 }
});

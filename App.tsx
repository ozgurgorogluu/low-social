import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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
import * as ImagePicker from "expo-image-picker";
import { decode } from "base64-arraybuffer";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./src/supabase";

const AUTH_REDIRECT_URL = "low://auth/callback";

type ScreenMode = "signin" | "signup" | "forgot" | "reset";
type Profile = { username: string | null; display_name: string; bio: string; country_code: string; avatar_url: string | null };
type SocialProfile = { id: string; username: string | null; display_name: string; avatar_url: string | null };
type SocialRequest = { id: string; sender_id: string; receiver_id: string; status: string; profile: SocialProfile };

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
  const [profile, setProfile] = useState<Profile>({ username: "", display_name: "", bio: "", country_code: "TR", avatar_url: null });
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [socialSearch, setSocialSearch] = useState("");
  const [searchResults, setSearchResults] = useState<SocialProfile[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<SocialRequest[]>([]);
  const [friends, setFriends] = useState<SocialRequest[]>([]);
  const [socialBusy, setSocialBusy] = useState(false);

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
      .select("username, display_name, bio, country_code, avatar_url")
      .eq("id", session.user.id)
      .single()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (data) setProfile({
          username: data.username ?? "",
          display_name: data.display_name ?? "",
          bio: data.bio ?? "",
          country_code: data.country_code ?? "TR",
          avatar_url: data.avatar_url ?? null
        });
        if (error && error.code !== "PGRST116") Alert.alert("Profil yüklenemedi", error.message);
        setProfileLoading(false);
      });
    return () => { cancelled = true; };
  }, [session?.user.id]);

  const pickAvatar = async () => {
    if (!session?.user.id || avatarBusy) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Fotoğraf izni gerekli", "Profil fotoğrafı seçebilmek için fotoğraf arşivi izni vermelisin.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
      base64: true
    });
    if (result.canceled || !result.assets?.[0]?.base64) return;
    const asset = result.assets[0];
    const mime = asset.mimeType || "image/jpeg";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) {
      Alert.alert("Desteklenmeyen dosya", "JPG, PNG veya WebP fotoğraf seç.");
      return;
    }
    setAvatarBusy(true);
    try {
      const path = `${session.user.id}/avatar.${mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"}`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, decode(asset.base64), {
        contentType: mime,
        cacheControl: "0",
        upsert: true
      });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const { error: updateError } = await supabase.from("profiles").update({
        avatar_url: data.publicUrl,
        updated_at: new Date().toISOString()
      }).eq("id", session.user.id);
      if (updateError) throw updateError;
      setProfile(current => ({ ...current, avatar_url: data.publicUrl }));
      Alert.alert("Fotoğraf güncellendi", "Profil fotoğrafın kaydedildi.");
    } catch (error) {
      Alert.alert("Fotoğraf yüklenemedi", error instanceof Error ? error.message : "Bir hata oluştu.");
    } finally {
      setAvatarBusy(false);
    }
  };

  const loadSocial = async () => {
    if (!session?.user.id) return;
    setSocialBusy(true);
    try {
      const userId = session.user.id;
      const { data: requestRows, error: requestError } = await supabase
        .from("friend_requests")
        .select("id, sender_id, receiver_id, status")
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);
      if (requestError) throw requestError;
      const rows = requestRows ?? [];
      const otherIds = [...new Set(rows.map(row => row.sender_id === userId ? row.receiver_id : row.sender_id))];
      let profileMap = new Map<string, SocialProfile>();
      if (otherIds.length) {
        const { data: people, error: peopleError } = await supabase
          .from("profiles")
          .select("id, username, display_name, avatar_url")
          .in("id", otherIds);
        if (peopleError) throw peopleError;
        profileMap = new Map<string, SocialProfile>((people ?? []).map(person => [person.id, person as SocialProfile] as [string, SocialProfile]));
      }
      const pending = rows.filter(row => row.status === "pending" && row.receiver_id === userId);
      const accepted = rows.filter(row => row.status === "accepted");
      setIncomingRequests(pending.map(row => ({ ...row, profile: profileMap.get(row.sender_id)! })).filter(row => !!row.profile));
      setFriends(accepted.map(row => {
        const otherId = row.sender_id === userId ? row.receiver_id : row.sender_id;
        return { ...row, profile: profileMap.get(otherId)! };
      }).filter(row => !!row.profile));
    } catch (error) {
      Alert.alert("Arkadaşlar yüklenemedi", error instanceof Error ? error.message : "Bir hata oluştu.");
    } finally {
      setSocialBusy(false);
    }
  };

  const searchPeople = async () => {
    if (!session?.user.id || socialSearch.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    setSocialBusy(true);
    try {
      const { data, error } = await supabase.from("profiles")
        .select("id, username, display_name, avatar_url")
        .ilike("username", `%${socialSearch.trim().replace(/[%_]/g, "")}%`)
        .neq("id", session.user.id)
        .limit(20);
      if (error) throw error;
      setSearchResults((data ?? []) as SocialProfile[]);
    } catch (error) {
      Alert.alert("Arama yapılamadı", error instanceof Error ? error.message : "Bir hata oluştu.");
    } finally {
      setSocialBusy(false);
    }
  };

  const sendFriendRequest = async (targetId: string) => {
    if (!session?.user.id) return;
    setSocialBusy(true);
    try {
      const userId = session.user.id;
      const { data: existing, error: checkError } = await supabase.from("friend_requests")
        .select("id,status")
        .or(`and(sender_id.eq.${userId},receiver_id.eq.${targetId}),and(sender_id.eq.${targetId},receiver_id.eq.${userId})`)
        .limit(1);
      if (checkError) throw checkError;
      if (existing?.length) {
        Alert.alert("İstek zaten mevcut", existing[0].status === "accepted" ? "Bu kullanıcı zaten arkadaşın." : "Bu kullanıcıyla zaten bir arkadaşlık isteğiniz var.");
        return;
      }
      const { error } = await supabase.from("friend_requests").insert({ sender_id: userId, receiver_id: targetId, status: "pending" });
      if (error) throw error;
      Alert.alert("İstek gönderildi", "Arkadaşlık isteğin gönderildi.");
      setSearchResults(current => current.filter(person => person.id !== targetId));
      await loadSocial();
    } catch (error) {
      Alert.alert("İstek gönderilemedi", error instanceof Error ? error.message : "Bir hata oluştu.");
    } finally {
      setSocialBusy(false);
    }
  };

  const respondToRequest = async (requestId: string, status: "accepted" | "rejected") => {
    if (!session?.user.id) return;
    setSocialBusy(true);
    try {
      const { error } = await supabase.from("friend_requests").update({
        status,
        updated_at: new Date().toISOString()
      }).eq("id", requestId).eq("receiver_id", session.user.id);
      if (error) throw error;
      await loadSocial();
    } catch (error) {
      Alert.alert("İşlem yapılamadı", error instanceof Error ? error.message : "Bir hata oluştu.");
    } finally {
      setSocialBusy(false);
    }
  };

  useEffect(() => {
    if (session?.user.id) void loadSocial();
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
                <View style={styles.avatarWrap}>
                  {profile.avatar_url ? <Image source={{ uri: profile.avatar_url }} style={styles.avatar} /> : <View style={styles.avatarPlaceholder}><Text style={styles.avatarInitial}>{(profile.display_name || profile.username || "L").slice(0,1).toUpperCase()}</Text></View>}
                  <TouchableOpacity style={styles.avatarButton} onPress={pickAvatar} disabled={avatarBusy}>
                    {avatarBusy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.avatarButtonText}>Fotoğrafı değiştir</Text>}
                  </TouchableOpacity>
                </View>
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
                <View style={styles.socialSection}>
                  <Text style={styles.sectionTitle}>Arkadaş bul</Text>
                  <View style={styles.searchRow}>
                    <TextInput style={[styles.input, styles.searchInput]} placeholder="Kullanıcı adı ara" placeholderTextColor="#77718B" autoCapitalize="none" value={socialSearch} onChangeText={setSocialSearch} />
                    <TouchableOpacity style={styles.searchButton} onPress={searchPeople} disabled={socialBusy}><Text style={styles.searchButtonText}>Ara</Text></TouchableOpacity>
                  </View>
                  {searchResults.map(person => <View key={person.id} style={styles.personRow}>
                    <View style={styles.personAvatar}>{person.avatar_url ? <Image source={{uri:person.avatar_url}} style={styles.personAvatarImage}/> : <Text style={styles.personAvatarText}>{(person.display_name || person.username || "?").slice(0,1).toUpperCase()}</Text>}</View>
                    <View style={styles.personInfo}><Text style={styles.personName}>{person.display_name || person.username}</Text><Text style={styles.personHandle}>@{person.username || "kullanici"}</Text></View>
                    <TouchableOpacity style={styles.smallAction} onPress={() => sendFriendRequest(person.id)}><Text style={styles.smallActionText}>Ekle</Text></TouchableOpacity>
                  </View>)}
                  <Text style={styles.sectionTitle}>Gelen istekler ({incomingRequests.length})</Text>
                  {incomingRequests.map(request => <View key={request.id} style={styles.personRow}>
                    <View style={styles.personInfo}><Text style={styles.personName}>{request.profile.display_name}</Text><Text style={styles.personHandle}>@{request.profile.username}</Text></View>
                    <TouchableOpacity style={styles.smallAction} onPress={() => respondToRequest(request.id, "accepted")}><Text style={styles.smallActionText}>Kabul</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.rejectAction} onPress={() => respondToRequest(request.id, "rejected")}><Text style={styles.rejectText}>Reddet</Text></TouchableOpacity>
                  </View>)}
                  <Text style={styles.sectionTitle}>Arkadaşlarım ({friends.length})</Text>
                  {friends.map(friend => <View key={friend.id} style={styles.personRow}>
                    <View style={styles.personAvatar}>{friend.profile.avatar_url ? <Image source={{uri:friend.profile.avatar_url}} style={styles.personAvatarImage}/> : <Text style={styles.personAvatarText}>{(friend.profile.display_name || friend.profile.username || "?").slice(0,1).toUpperCase()}</Text>}</View>
                    <View style={styles.personInfo}><Text style={styles.personName}>{friend.profile.display_name}</Text><Text style={styles.personHandle}>@{friend.profile.username}</Text></View>
                    <Text style={styles.friendStatus}>Arkadaş</Text>
                  </View>)}
                  {socialBusy ? <ActivityIndicator color="#C084FC" /> : null}
                </View>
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
  avatarWrap: { alignItems: "center", marginBottom: 20 },
  avatar: { width: 104, height: 104, borderRadius: 52, backgroundColor: "#251A35" },
  avatarPlaceholder: { width: 104, height: 104, borderRadius: 52, backgroundColor: "#2A1B3D", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#A855F7" },
  avatarInitial: { color: "#FFFFFF", fontSize: 38, fontWeight: "800" },
  avatarButton: { backgroundColor: "#39234F", borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10, marginTop: 10 },
  avatarButtonText: { color: "#E9D5FF", fontWeight: "700", fontSize: 13 },
  socialSection: { marginTop: 26, paddingTop: 18, borderTopWidth: 1, borderTopColor: "#35234F" },
  sectionTitle: { color: "#E9D5FF", fontSize: 15, fontWeight: "800", marginTop: 16, marginBottom: 10 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  searchInput: { flex: 1, marginBottom: 0 },
  searchButton: { backgroundColor: "#8B35D6", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 15 },
  searchButtonText: { color: "#FFFFFF", fontWeight: "800" },
  personRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#2B2039", gap: 9 },
  personAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#35234F", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  personAvatarImage: { width: 38, height: 38, borderRadius: 19 },
  personAvatarText: { color: "#FFFFFF", fontWeight: "800" },
  personInfo: { flex: 1 },
  personName: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  personHandle: { color: "#A9A1B8", fontSize: 11, marginTop: 2 },
  smallAction: { backgroundColor: "#7132A8", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  smallActionText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  rejectAction: { paddingHorizontal: 8, paddingVertical: 8 },
  rejectText: { color: "#F0ABFC", fontSize: 11, fontWeight: "700" },
  friendStatus: { color: "#C4B5FD", fontSize: 11, fontWeight: "700" },
  input: { backgroundColor: "#0D0916", borderWidth: 1, borderColor: "#3B2B51", color: "#FFFFFF", borderRadius: 13, paddingHorizontal: 15, paddingVertical: 15, marginBottom: 12, fontSize: 15 },
  primaryButton: { backgroundColor: "#8B35D6", borderRadius: 14, paddingVertical: 16, alignItems: "center", marginTop: 8 },
  primaryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  secondaryButton: { borderColor: "#A855F7", borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 12 },
  secondaryText: { color: "#D8B4FE", fontWeight: "700" },
  switchButton: { alignItems: "center", paddingVertical: 14 },
  switchText: { color: "#C084FC", fontSize: 14, fontWeight: "600" },
  footer: { color: "#655B73", textAlign: "center", fontSize: 10, letterSpacing: 2, marginTop: 32 }
});

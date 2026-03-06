import { Audio } from 'expo-av';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, Alert,
    FlatList, KeyboardAvoidingView, Platform,
    SafeAreaView,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text, TextInput, TouchableOpacity,
    View
} from 'react-native';
import { askByVoice, askQuestion, textToSpeech } from '../api';
import { colors, radius, SAMPLE_QUESTIONS, spacing } from '../theme';

export default function ChatScreen({ navigation }) {
  const [messages,    setMessages]    = useState([]);
  const [inputText,   setInputText]   = useState('');
  const [language,    setLanguage]    = useState('English');
  const [loading,     setLoading]     = useState(false);
  const [recording,   setRecording]   = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [playingId,   setPlayingId]   = useState(null);
  const [sound,       setSound]       = useState(null);
  const [showSamples, setShowSamples] = useState(true);
  const flatListRef = useRef();

  useEffect(() => {
    return () => { if (sound) sound.unloadAsync(); };
  }, [sound]);

  // ── Send text question ───────────────────────────────────────────────────
  const handleSend = async (questionText) => {
    const q = (questionText || inputText).trim();
    if (!q || loading) return;

    setInputText('');
    setShowSamples(false);
    const userMsg = { id: Date.now(), role: 'user', text: q };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await askQuestion({ question: q, language });
      const botMsg = {
        id:        Date.now() + 1,
        role:      'bot',
        text:      res.answer,
        answer_en: res.answer_en,
        passages:  res.passages,
        language,
      };
      setMessages(prev => [...prev, botMsg]);
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      Alert.alert('Error', e.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ── Voice recording ──────────────────────────────────────────────────────
  const startRecording = async () => {
    try {
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) {
        Alert.alert('Permission needed', 'Please allow microphone access in Settings.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording: rec } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      setRecording(rec);
      setIsRecording(true);
    } catch (e) {
      Alert.alert('Error', 'Could not start recording');
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    setIsRecording(false);
    setLoading(true);
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setRecording(null);
      setShowSamples(false);

      const userMsg = { id: Date.now(), role: 'user', text: '🎙️ Voice question...', isVoice: true };
      setMessages(prev => [...prev, userMsg]);

      const res = await askByVoice({ audioUri: uri, language });

      // Update user message with transcript
      setMessages(prev => prev.map(m =>
        m.id === userMsg.id ? { ...m, text: res.transcript || '🎙️ Voice question' } : m
      ));

      const botMsg = {
        id:        Date.now() + 1,
        role:      'bot',
        text:      res.answer,
        answer_en: res.answer_en,
        passages:  res.passages,
        language,
      };
      setMessages(prev => [...prev, botMsg]);
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      Alert.alert('Error', 'Could not process voice. Please try again.');
      setMessages(prev => prev.filter(m => !m.isVoice || m.text !== '🎙️ Voice question...'));
    } finally {
      setLoading(false);
    }
  };

  // ── TTS playback ─────────────────────────────────────────────────────────
  const handleTTS = async (msg) => {
    if (playingId === msg.id) {
      if (sound) { await sound.stopAsync(); setPlayingId(null); }
      return;
    }
    try {
      if (sound) await sound.unloadAsync();
      setPlayingId(msg.id);
      const res = await textToSpeech({ text: msg.text, language: msg.language });
      const audioData = `data:audio/wav;base64,${res.audio_base64}`;
      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri: audioData },
        { shouldPlay: true }
      );
      setSound(newSound);
      newSound.setOnPlaybackStatusUpdate(status => {
        if (status.didJustFinish) setPlayingId(null);
      });
    } catch (e) {
      setPlayingId(null);
      Alert.alert('Error', 'Could not play audio');
    }
  };

  // ── Render message ───────────────────────────────────────────────────────
  const renderMessage = ({ item }) => {
    const isUser = item.role === 'user';
    return (
      <View style={[styles.msgRow, isUser ? styles.msgRowUser : styles.msgRowBot]}>
        {!isUser && <Text style={styles.avatar}>🧘</Text>}
        <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}>
          <Text style={[styles.bubbleText, isUser ? styles.bubbleTextUser : styles.bubbleTextBot]}>
            {item.text}
          </Text>

          {/* Bot message actions */}
          {!isUser && (
            <View style={styles.msgActions}>
              <TouchableOpacity
                style={[styles.actionBtn, playingId === item.id && styles.actionBtnActive]}
                onPress={() => handleTTS(item)}
              >
                <Text style={styles.actionBtnText}>
                  {playingId === item.id ? '⏹ Stop' : '🔊 Listen'}
                </Text>
              </TouchableOpacity>

              {item.answer_en && item.language !== 'English' && (
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => Alert.alert('English', item.answer_en)}
                >
                  <Text style={styles.actionBtnText}>🇬🇧 English</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Source passages */}
          {!isUser && item.passages?.length > 0 && (
            <TouchableOpacity
              onPress={() => Alert.alert(
                'Source Passages',
                item.passages.map((p, i) =>
                  `[${i+1}] ${p.kanda || ''}\n${p.text}\nScore: ${p.score}`
                ).join('\n\n')
              )}
            >
              <Text style={styles.sourcesLink}>📜 {item.passages.length} source passages</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgPrimary} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Text style={styles.headerBtnText}>←</Text>
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>🪔 Sutradhar</Text>
          <Text style={styles.headerSub}>Valmiki · {language}</Text>
        </View>

        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => navigation.navigate('Language', {
            currentLanguage: language,
            onSelect: setLanguage
          })}
        >
          <Text style={styles.headerBtnText}>🌐</Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        {/* Messages or sample questions */}
        {messages.length === 0 && showSamples ? (
          <ScrollView contentContainerStyle={styles.samplesContainer}>
            <Text style={styles.samplesTitle}>Ask Valmiki</Text>
            <Text style={styles.samplesSubtitle}>Tap a question or type your own</Text>
            {SAMPLE_QUESTIONS.map((q, i) => (
              <TouchableOpacity
                key={i}
                style={styles.sampleChip}
                onPress={() => handleSend(q)}
                activeOpacity={0.7}
              >
                <Text style={styles.sampleText}>{q}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={item => item.id.toString()}
            renderItem={renderMessage}
            contentContainerStyle={styles.messagesList}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          />
        )}

        {/* Loading indicator */}
        {loading && (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={colors.gold} />
            <Text style={styles.loadingText}>Valmiki is composing...</Text>
          </View>
        )}

        {/* Input bar */}
        <View style={styles.inputBar}>
          <TextInput
            style={styles.textInput}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Ask about the Ramayana..."
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={() => handleSend()}
          />

          {/* Voice button */}
          <TouchableOpacity
            style={[styles.voiceBtn, isRecording && styles.voiceBtnActive]}
            onPress={isRecording ? stopRecording : startRecording}
            disabled={loading}
            activeOpacity={0.8}
          >
            <Text style={styles.voiceBtnText}>{isRecording ? '⏹' : '🎙️'}</Text>
          </TouchableOpacity>

          {/* Send button */}
          <TouchableOpacity
            style={[styles.sendBtn, (!inputText.trim() || loading) && styles.sendBtnDisabled]}
            onPress={() => handleSend()}
            disabled={!inputText.trim() || loading}
            activeOpacity={0.8}
          >
            <Text style={styles.sendBtnText}>→</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container:       { flex: 1, backgroundColor: colors.bgPrimary },
  header:          { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bgSecondary },
  headerBtn:       { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerBtnText:   { fontSize: 20, color: colors.gold },
  headerCenter:    { flex: 1, alignItems: 'center' },
  headerTitle:     { fontSize: 18, color: colors.gold, fontWeight: '700', fontFamily: 'serif' },
  headerSub:       { fontSize: 11, color: colors.textMuted, letterSpacing: 1 },

  messagesList:    { padding: spacing.md, paddingBottom: spacing.lg },
  msgRow:          { flexDirection: 'row', marginBottom: spacing.md, alignItems: 'flex-end' },
  msgRowUser:      { justifyContent: 'flex-end' },
  msgRowBot:       { justifyContent: 'flex-start' },
  avatar:          { fontSize: 24, marginRight: spacing.sm, marginBottom: 4 },
  bubble:          { maxWidth: '80%', borderRadius: radius.md, padding: spacing.md },
  bubbleUser:      { backgroundColor: colors.saffronDim, borderBottomRightRadius: 4 },
  bubbleBot:       { backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  bubbleText:      { fontSize: 15, lineHeight: 22 },
  bubbleTextUser:  { color: colors.textPrimary },
  bubbleTextBot:   { color: colors.textPrimary },

  msgActions:      { flexDirection: 'row', gap: 8, marginTop: spacing.sm, flexWrap: 'wrap' },
  actionBtn:       { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, borderWidth: 1, borderColor: colors.borderAccent, backgroundColor: colors.bgSecondary },
  actionBtnActive: { borderColor: colors.gold, backgroundColor: 'rgba(240,165,0,0.1)' },
  actionBtnText:   { color: colors.textSecondary, fontSize: 12 },
  sourcesLink:     { color: colors.textMuted, fontSize: 11, marginTop: spacing.sm, textDecorationLine: 'underline' },

  loadingRow:      { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  loadingText:     { color: colors.textMuted, fontSize: 13, fontStyle: 'italic' },

  samplesContainer: { padding: spacing.lg, paddingTop: spacing.xl },
  samplesTitle:     { fontSize: 28, color: colors.gold, fontFamily: 'serif', textAlign: 'center', marginBottom: spacing.xs },
  samplesSubtitle:  { fontSize: 13, color: colors.textMuted, textAlign: 'center', marginBottom: spacing.xl, letterSpacing: 0.5 },
  sampleChip:       { backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  sampleText:       { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },

  inputBar:        { flexDirection: 'row', alignItems: 'flex-end', padding: spacing.sm, paddingBottom: Platform.OS === 'ios' ? spacing.md : spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bgSecondary, gap: spacing.sm },
  textInput:       { flex: 1, backgroundColor: colors.bgInput, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, color: colors.textPrimary, fontSize: 15, maxHeight: 100 },
  voiceBtn:        { width: 44, height: 44, borderRadius: radius.full, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.borderAccent, alignItems: 'center', justifyContent: 'center' },
  voiceBtnActive:  { backgroundColor: 'rgba(192,64,48,0.2)', borderColor: colors.error },
  voiceBtnText:    { fontSize: 20 },
  sendBtn:         { width: 44, height: 44, borderRadius: radius.full, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  sendBtnDisabled: { backgroundColor: colors.goldDim, opacity: 0.5 },
  sendBtnText:     { fontSize: 20, color: colors.bgPrimary, fontWeight: '700' },
});
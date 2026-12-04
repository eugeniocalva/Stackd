package com.stackd.app;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

// Add by voice — P0 speech test (docs/voice-assistant-prd.md §10).
// THROWAWAY: voice/p0-speech-lab branch only. It reports what the phone's
// recognizer offers and writes for a reading; the real plugin
// (plugins/stackd-speech) is designed in P3 from what this one finds.
//   status({lang})        recognizer present, on-device present, installed
//                         on-device languages (Android 13+), the service
//   start({lang, mode})   mode 'ondevice' (Android 12+ createOnDeviceSpeechRecognizer)
//                         or 'default' (the system recognizer, EXTRA_PREFER_OFFLINE)
//                         or 'own-small' / 'own-large' (our own models, OwnSpeech —
//                         round 3: the Redmi has no on-device recognizer)
//   stop() / cancel()
//   decodeFile({model, path, hints})  emulator check: decode a WAV, no mic
//   events: partial {text}, final {texts, confidences, ms, mode},
//           error {code, name, ms}, state {state: ready|speech|end}
// Every SpeechRecognizer call runs on the main thread, as the API requires.
@CapacitorPlugin(
    name = "SpeechLab",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") }
)
public class SpeechLabPlugin extends Plugin {

    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private String mode = "default";
    private long startedAt;
    private int hintCount;
    private OwnSpeech own;
    private volatile int ownSession;          // bumped by cancel: drops a late result
    private volatile boolean ownStop;         // JS asked to stop listening
    private volatile boolean ownListening;

    private OwnSpeech own() {
        if (own == null) own = new OwnSpeech(getContext().getAssets());
        return own;
    }

    // ---- status -------------------------------------------------------------

    @PluginMethod
    public void status(PluginCall call) {
        final String lang = call.getString("lang", "en-US");
        final JSObject ret = new JSObject();
        ret.put("platform", "android");
        ret.put("sdk", Build.VERSION.SDK_INT);
        ret.put("release", Build.VERSION.RELEASE);
        ret.put("device", Build.MANUFACTURER + " " + Build.MODEL);
        ret.put("recognitionAvailable", SpeechRecognizer.isRecognitionAvailable(getContext()));
        final boolean onDevice = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
        ret.put("onDeviceAvailable", onDevice);
        ret.put("permission", getPermissionState("microphone").toString());
        JSArray models = new JSArray();
        if (own().has(OwnSpeech.SMALL)) models.put(OwnSpeech.SMALL);
        if (own().has(OwnSpeech.LARGE)) models.put(OwnSpeech.LARGE);
        ret.put("ownModels", models);
        try {
            String svc = Settings.Secure.getString(getContext().getContentResolver(), "voice_recognition_service");
            if (svc != null) {
                ComponentName cn = ComponentName.unflattenFromString(svc);
                ret.put("service", cn != null ? cn.getPackageName() : svc);
            }
        } catch (Exception ignored) {
            // not readable on this phone
        }

        if (Build.VERSION.SDK_INT < 33 || !onDevice) {
            call.resolve(ret);
            return;
        }
        final AtomicBoolean done = new AtomicBoolean(false);
        main.post(() -> {
            final SpeechRecognizer probe;
            try {
                probe = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            } catch (Exception e) {
                ret.put("supportError", "create: " + e.getMessage());
                if (done.compareAndSet(false, true)) call.resolve(ret);
                return;
            }
            main.postDelayed(() -> {
                if (done.compareAndSet(false, true)) {
                    ret.put("supportError", "timeout");
                    probe.destroy();
                    call.resolve(ret);
                }
            }, 4000);
            probe.checkRecognitionSupport(recognizeIntent(lang, false), ContextCompat.getMainExecutor(getContext()),
                new RecognitionSupportCallback() {
                    @Override
                    public void onSupportResult(@NonNull RecognitionSupport s) {
                        if (!done.compareAndSet(false, true)) return;
                        ret.put("installed", toArray(s.getInstalledOnDeviceLanguages()));
                        ret.put("pending", toArray(s.getPendingOnDeviceLanguages()));
                        ret.put("supported", toArray(s.getSupportedOnDeviceLanguages()));
                        probe.destroy();
                        call.resolve(ret);
                    }

                    @Override
                    public void onError(int error) {
                        if (!done.compareAndSet(false, true)) return;
                        ret.put("supportError", errorName(error));
                        probe.destroy();
                        call.resolve(ret);
                    }
                });
        });
    }

    private static JSArray toArray(List<String> list) {
        JSArray a = new JSArray();
        if (list != null) for (String s : list) a.put(s);
        return a;
    }

    // ---- start / stop -------------------------------------------------------

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micPermission");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void micPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            begin(call);
        } else {
            call.reject("microphone not allowed", "denied");
        }
    }

    private void begin(final PluginCall call) {
        final String lang = call.getString("lang", "en-US");
        final String wanted = call.getString("mode", "ondevice");
        // round 2 (D28): the user's own names as hints (Android 13+), kept on the phone
        final ArrayList<String> hints = new ArrayList<>();
        JSArray raw = call.getArray("hints");
        if (raw != null) {
            for (int i = 0; i < raw.length() && hints.size() < 100; i++) {
                String h = raw.optString(i, null);
                if (h != null && !h.isEmpty()) hints.add(h);
            }
        }
        hintCount = hints.size();
        if (OwnSpeech.SMALL.equals(wanted) || OwnSpeech.LARGE.equals(wanted)) {
            beginOwn(call, wanted, hints);
            return;
        }
        main.post(() -> {
            destroyRecognizer();
            boolean canOnDevice = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
            boolean useOnDevice = "ondevice".equals(wanted);
            if (useOnDevice && !canOnDevice) {
                call.reject("on-device recognition is not available on this phone", "unavailable");
                return;
            }
            if (!useOnDevice && !SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("no speech recognizer on this phone", "unavailable");
                return;
            }
            try {
                recognizer = useOnDevice
                    ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext())
                    : SpeechRecognizer.createSpeechRecognizer(getContext());
            } catch (Exception e) {
                call.reject("could not create the recognizer: " + e.getMessage(), "unavailable");
                return;
            }
            mode = useOnDevice ? "ondevice" : "default";
            recognizer.setRecognitionListener(listener);
            startedAt = SystemClock.elapsedRealtime();
            Intent intent = recognizeIntent(lang, !useOnDevice);
            if (Build.VERSION.SDK_INT >= 33 && !hints.isEmpty()) {
                intent.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, hints);
            }
            recognizer.startListening(intent);
            JSObject ret = new JSObject();
            ret.put("mode", mode);
            call.resolve(ret);
        });
    }

    // ---- own models (round 3) -------------------------------------------------

    private void beginOwn(final PluginCall call, final String model, final ArrayList<String> hints) {
        if (!own().has(model)) {
            call.reject("this test build has no " + model + " model", "unavailable");
            return;
        }
        main.post(this::destroyRecognizer);
        final int session = ++ownSession;
        ownStop = false;
        ownListening = true;
        mode = model;
        new Thread(() -> runOwn(call, session, model, hints), "own-speech").start();
    }

    private void runOwn(PluginCall call, int session, String model, ArrayList<String> hints) {
        long loadMs;
        try {
            own().recognizer(model);          // first use loads the model (seconds)
            loadMs = own().lastLoadMs;
        } catch (Throwable t) {
            ownListening = false;
            call.reject("could not load the model: " + t, "unavailable");
            return;
        }
        final int rate = 16000;
        int min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec;
        try {
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate,
                AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, rate));
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("not initialized");
            rec.startRecording();
        } catch (Throwable t) {
            ownListening = false;
            call.reject("microphone: " + t, "audio");
            return;
        }
        JSObject ok = new JSObject();
        ok.put("mode", model);
        ok.put("loadMs", loadMs);
        call.resolve(ok);
        startedAt = SystemClock.elapsedRealtime();
        state("ready");

        // Simple energy endpoint: noise floor from the first 300 ms, speech
        // above 3x the floor, stop after 1.2 s of quiet once speech was heard.
        short[] chunk = new short[rate / 10];
        float[] buf = new float[rate * 16];
        int n = 0, quiet = 0, chunks = 0;
        double floor = 0;
        boolean speech = false;
        try {
            while (session == ownSession && !ownStop && n + chunk.length <= buf.length) {
                int got = rec.read(chunk, 0, chunk.length);
                if (got <= 0) break;
                double sum = 0;
                for (int i = 0; i < got; i++) {
                    float f = chunk[i] / 32768f;
                    buf[n++] = f;
                    sum += f * f;
                }
                double rms = Math.sqrt(sum / got);
                chunks++;
                if (chunks <= 3) { floor = Math.max(floor, rms); continue; }
                double th = Math.max(0.012, floor * 3);
                if (rms > th) {
                    if (!speech) { speech = true; state("speech"); }
                    quiet = 0;
                } else if (speech && ++quiet >= 12) {
                    break;
                }
                if (!speech && chunks > 80) break;   // 8 s and nothing said
            }
        } finally {
            try { rec.stop(); } catch (Throwable ignored) { /* already stopped */ }
            rec.release();
        }
        if (session != ownSession) return;    // cancelled
        state("end");
        if (!speech && !ownStop) {
            ownListening = false;
            JSObject d = new JSObject();
            d.put("code", 6);
            d.put("name", "SPEECH_TIMEOUT");
            d.put("ms", ms());
            d.put("mode", model);
            notifyListeners("error", d);
            return;
        }
        float[] samples = new float[n];
        System.arraycopy(buf, 0, samples, 0, n);
        long t0 = SystemClock.elapsedRealtime();
        try {
            String text = own().decode(model, samples, hints);
            if (session != ownSession) return;
            JSObject d = new JSObject();
            JSArray texts = new JSArray();
            if (!text.isEmpty()) texts.put(text);
            d.put("texts", texts);
            d.put("confidences", new JSArray());
            d.put("hints", own().hotwordCount(model, hints));
            d.put("ms", SystemClock.elapsedRealtime() - t0);
            d.put("audioMs", n * 1000L / rate);
            d.put("loadMs", loadMs);
            d.put("mode", model);
            notifyListeners("final", d);
        } catch (Throwable t) {
            JSObject d = new JSObject();
            d.put("code", -1);
            d.put("name", "DECODE");
            d.put("message", String.valueOf(t));
            d.put("mode", model);
            notifyListeners("error", d);
        } finally {
            ownListening = false;
        }
    }

    @PluginMethod
    public void decodeFile(final PluginCall call) {
        final String model = call.getString("model", OwnSpeech.LARGE);
        final String path = call.getString("path", "");
        final ArrayList<String> hints = new ArrayList<>();
        JSArray raw = call.getArray("hints");
        if (raw != null) for (int i = 0; i < raw.length(); i++) {
            String h = raw.optString(i, null);
            if (h != null && !h.isEmpty()) hints.add(h);
        }
        new Thread(() -> {
            try {
                File f = new File(getContext().getExternalFilesDir(null), path);
                float[] samples;
                try (InputStream in = new FileInputStream(f)) { samples = OwnSpeech.readWav(in); }
                own().recognizer(model);
                long load = own().lastLoadMs;
                long t0 = SystemClock.elapsedRealtime();
                String text = own().decode(model, samples, hints);
                JSObject d = new JSObject();
                d.put("text", text);
                d.put("ms", SystemClock.elapsedRealtime() - t0);
                d.put("loadMs", load);
                d.put("audioMs", samples.length / 16);
                d.put("hints", own().hotwordCount(model, hints));
                call.resolve(d);
            } catch (Throwable t) {
                call.reject(String.valueOf(t));
            }
        }, "own-speech-file").start();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        ownStop = true;
        main.post(() -> {
            if (recognizer != null) recognizer.stopListening();
            call.resolve();
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        ownSession++;
        main.post(() -> {
            destroyRecognizer();
            call.resolve();
        });
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        ownSession++;
        main.post(this::destroyRecognizer);
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        main.post(this::destroyRecognizer);
    }

    private void destroyRecognizer() {
        if (recognizer != null) {
            try {
                recognizer.cancel();
                recognizer.destroy();
            } catch (Exception ignored) {
                // already gone
            }
            recognizer = null;
        }
    }

    private Intent recognizeIntent(String lang, boolean preferOffline) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
        if (preferOffline) intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        return intent;
    }

    // ---- listener -----------------------------------------------------------

    private long ms() {
        return SystemClock.elapsedRealtime() - startedAt;
    }

    private void state(String s) {
        JSObject d = new JSObject();
        d.put("state", s);
        notifyListeners("state", d);
    }

    private final RecognitionListener listener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) { state("ready"); }
        @Override public void onBeginningOfSpeech() { state("speech"); }
        @Override public void onRmsChanged(float rmsdB) { }
        @Override public void onBufferReceived(byte[] buffer) { }
        @Override public void onEndOfSpeech() { state("end"); }
        @Override public void onEvent(int eventType, Bundle params) { }

        @Override
        public void onError(int error) {
            JSObject d = new JSObject();
            d.put("code", error);
            d.put("name", errorName(error));
            d.put("ms", ms());
            d.put("mode", mode);
            notifyListeners("error", d);
            destroyRecognizer();
        }

        @Override
        public void onPartialResults(Bundle partial) {
            ArrayList<String> texts = partial.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (texts == null || texts.isEmpty()) return;
            JSObject d = new JSObject();
            d.put("text", texts.get(0));
            notifyListeners("partial", d);
        }

        @Override
        public void onResults(Bundle results) {
            ArrayList<String> texts = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            float[] conf = results.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES);
            JSObject d = new JSObject();
            d.put("texts", toArray(texts));
            JSArray c = new JSArray();
            if (conf != null) {
                for (float f : conf) {
                    try {
                        c.put((double) f);
                    } catch (org.json.JSONException ignored) {
                        // NaN / infinite score: left out
                    }
                }
            }
            d.put("confidences", c);
            d.put("hints", Build.VERSION.SDK_INT >= 33 ? hintCount : 0);
            d.put("ms", ms());
            d.put("mode", mode);
            notifyListeners("final", d);
            destroyRecognizer();
        }
    };

    private static String errorName(int code) {
        switch (code) {
            case 1: return "NETWORK_TIMEOUT";
            case 2: return "NETWORK";
            case 3: return "AUDIO";
            case 4: return "SERVER";
            case 5: return "CLIENT";
            case 6: return "SPEECH_TIMEOUT";
            case 7: return "NO_MATCH";
            case 8: return "RECOGNIZER_BUSY";
            case 9: return "INSUFFICIENT_PERMISSIONS";
            case 10: return "TOO_MANY_REQUESTS";
            case 11: return "SERVER_DISCONNECTED";
            case 12: return "LANGUAGE_NOT_SUPPORTED";
            case 13: return "LANGUAGE_UNAVAILABLE";
            case 14: return "CANNOT_CHECK_SUPPORT";
            case 15: return "CANNOT_LISTEN_TO_DOWNLOAD_EVENTS";
            default: return "ERROR_" + code;
        }
    }
}

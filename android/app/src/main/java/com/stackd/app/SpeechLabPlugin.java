package com.stackd.app;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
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
//   stop() / cancel()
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

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            if (recognizer != null) recognizer.stopListening();
            call.resolve();
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        main.post(() -> {
            destroyRecognizer();
            call.resolve();
        });
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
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

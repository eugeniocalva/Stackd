package com.stackd.app;

import android.content.res.AssetManager;
import android.os.SystemClock;

import com.k2fsa.sherpa.onnx.FeatureConfig;
import com.k2fsa.sherpa.onnx.OfflineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineMoonshineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineStream;
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

// Add by voice — P0 round 3 (Redmi has no on-device recognizer, D35 test).
// THROWAWAY: voice/p0-speech-lab branch only. Our own offline English models
// through sherpa-onnx (Apache-2.0), shipped as assets of the DEBUG build only
// (android/app/src/debug/assets/sherpa/, fetched by tools/voice-lab/fetch-models.sh):
//   own-small  Moonshine tiny, English (MIT)            ~43 MB, no hints
//   own-large  NeMo FastConformer transducer, int8      ~136 MB, name hints
//              (NVIDIA, trained on 24,500 h of English)
// Audio never leaves the phone: the models run in this process.
final class OwnSpeech {

    static final String SMALL = "own-small";
    static final String LARGE = "own-large";

    private final AssetManager assets;
    private final Map<String, OfflineRecognizer> loaded = new HashMap<>();
    private Set<String> largeTokens;
    long lastLoadMs;

    OwnSpeech(AssetManager assets) {
        this.assets = assets;
    }

    private static String dir(String model) {
        return SMALL.equals(model) ? "sherpa/small" : "sherpa/large";
    }

    boolean has(String model) {
        try {
            String[] files = assets.list(dir(model));
            return files != null && files.length > 0;
        } catch (IOException e) {
            return false;
        }
    }

    synchronized OfflineRecognizer recognizer(String model) {
        OfflineRecognizer r = loaded.get(model);
        if (r != null) {
            lastLoadMs = 0;
            return r;
        }
        long t0 = SystemClock.elapsedRealtime();
        String d = dir(model);
        OfflineModelConfig mc = new OfflineModelConfig();
        mc.setTokens(d + "/tokens.txt");
        mc.setNumThreads(4);
        mc.setDebug(false);
        mc.setProvider("cpu");
        OfflineRecognizerConfig rc = new OfflineRecognizerConfig();
        FeatureConfig fc = new FeatureConfig();
        fc.setSampleRate(16000);
        fc.setFeatureDim(80);
        rc.setFeatConfig(fc);
        if (SMALL.equals(model)) {
            OfflineMoonshineModelConfig m = new OfflineMoonshineModelConfig();
            m.setEncoder(d + "/encoder_model.ort");
            m.setMergedDecoder(d + "/decoder_model_merged.ort");
            mc.setMoonshine(m);
            rc.setDecodingMethod("greedy_search");
        } else {
            OfflineTransducerModelConfig t = new OfflineTransducerModelConfig();
            t.setEncoder(d + "/encoder.int8.onnx");
            t.setDecoder(d + "/decoder.int8.onnx");
            t.setJoiner(d + "/joiner.int8.onnx");
            mc.setTransducer(t);
            mc.setModelType("nemo_transducer");
            // modified beam search is what lets per-utterance hotwords bias names
            rc.setDecodingMethod("modified_beam_search");
            rc.setMaxActivePaths(4);
            rc.setHotwordsScore(1.5f);
        }
        rc.setModelConfig(mc);
        r = new OfflineRecognizer(assets, rc);
        loaded.put(model, r);
        lastLoadMs = SystemClock.elapsedRealtime() - t0;
        return r;
    }

    /** Decode 16 kHz mono samples; hints only reach the large (transducer) model. */
    String decode(String model, float[] samples, List<String> hints) {
        OfflineRecognizer r = recognizer(model);
        String hw = LARGE.equals(model) ? hotwords(hints) : "";
        OfflineStream s = hw.isEmpty() ? r.createStream() : r.createStream(hw);
        try {
            s.acceptWaveform(samples, 16000);
            r.decode(s);
            return r.getResult(s).getText().trim();
        } finally {
            s.release();
        }
    }

    int hotwordCount(String model, List<String> hints) {
        if (!LARGE.equals(model) || hints == null || hints.isEmpty()) return 0;
        String hw = hotwords(hints);
        return hw.isEmpty() ? 0 : hw.split("\n").length;
    }

    // sherpa-onnx takes hotwords as model tokens (sentencepiece pieces, "▁"
    // starts a word). Greedy longest match against tokens.txt; a name with a
    // character the model has no piece for is left out.
    private String hotwords(List<String> hints) {
        if (hints == null || hints.isEmpty()) return "";
        Set<String> toks = largeTokens();
        StringBuilder out = new StringBuilder();
        for (String h : hints) {
            String line = encode(h, toks);
            if (line == null) line = encode(h.toLowerCase(), toks);
            if (line == null) continue;
            if (out.length() > 0) out.append('\n');
            out.append(line);
        }
        return out.toString();
    }

    private static String encode(String phrase, Set<String> toks) {
        StringBuilder line = new StringBuilder();
        for (String word : phrase.trim().split("\\s+")) {
            if (word.isEmpty()) continue;
            String w = "▁" + word;
            int i = 0;
            while (i < w.length()) {
                int j = w.length();
                while (j > i && !toks.contains(w.substring(i, j))) j--;
                if (j == i) return null;
                if (line.length() > 0) line.append(' ');
                line.append(w, i, j);
                i = j;
            }
        }
        return line.length() == 0 ? null : line.toString();
    }

    private synchronized Set<String> largeTokens() {
        if (largeTokens != null) return largeTokens;
        Set<String> set = new HashSet<>();
        try (InputStream in = assets.open(dir(LARGE) + "/tokens.txt");
             BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String l;
            while ((l = br.readLine()) != null) {
                int sp = l.lastIndexOf(' ');
                if (sp > 0) set.add(l.substring(0, sp));
            }
        } catch (IOException ignored) {
            // no tokens: hints are skipped
        }
        largeTokens = set;
        return set;
    }

    /** 16-bit PCM mono WAV → floats (emulator check only: decodeFile). */
    static float[] readWav(InputStream in) throws IOException {
        java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        int r;
        while ((r = in.read(buf)) > 0) bo.write(buf, 0, r);
        byte[] all = bo.toByteArray();
        int p = 12;
        while (p + 8 <= all.length) {
            String id = new String(all, p, 4, StandardCharsets.US_ASCII);
            int len = (all[p + 4] & 0xff) | (all[p + 5] & 0xff) << 8 | (all[p + 6] & 0xff) << 16 | (all[p + 7] & 0xff) << 24;
            if ("data".equals(id)) {
                int n = Math.min(len, all.length - p - 8) / 2;
                float[] f = new float[n];
                for (int k = 0; k < n; k++) {
                    int lo = all[p + 8 + 2 * k] & 0xff;
                    int hi = all[p + 9 + 2 * k];
                    f[k] = ((hi << 8) | lo) / 32768f;
                }
                return f;
            }
            p += 8 + len + (len & 1);
        }
        throw new IOException("no data chunk");
    }
}

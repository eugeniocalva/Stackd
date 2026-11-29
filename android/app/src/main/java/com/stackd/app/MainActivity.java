package com.stackd.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Add by voice P0 speech test (voice/p0-speech-lab branch only)
        registerPlugin(SpeechLabPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

package com.findock.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        FinDockHotUpdatePlugin.guardBootBeforeBridge(this);
        registerPlugin(FinDockBackupPlugin.class);
        registerPlugin(FinDockHotUpdatePlugin.class);
        super.onCreate(savedInstanceState);
    }
}

package com.meman.moveman;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.webkit.CookieManager;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class EstimateMonitorService extends Service {
    public static final String PREFS_NAME = "meman_notify_prefs";
    public static final String KEY_BG_ENABLED = "bg_enabled";
    public static final String KEY_REMIND_MINUTES = "remind_minutes";
    public static final String KEY_LAST_NOTIFIED_ID = "last_notified_id";
    public static final String KEY_LAST_ALERT_AT = "last_alert_at";
    public static final String KEY_IS_FOREGROUND = "is_foreground";
    public static final String KEY_BASE_URL = "base_url";
    public static final String DEFAULT_BASE_URL = "https://move-man.onrender.com";

    public static final String CHANNEL_BG_MONITOR = "meman_bg_monitor";
    public static final String CHANNEL_NEW_ESTIMATE = "meman_new_estimate";
    private static final int FG_SERVICE_NOTIF_ID = 1001;

    private ScheduledExecutorService scheduler;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String pendingSpeech = null;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    public static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel bgChannel = new NotificationChannel(
                CHANNEL_BG_MONITOR,
                "견적 알림 대기 상태",
                NotificationManager.IMPORTANCE_LOW
        );
        bgChannel.setDescription("앱이 백그라운드에 있을 때 신규 견적 접수를 확인합니다.");
        bgChannel.setShowBadge(false);
        nm.createNotificationChannel(bgChannel);

        NotificationChannel alertChannel = new NotificationChannel(
                CHANNEL_NEW_ESTIMATE,
                "신규 견적 접수 알림",
                NotificationManager.IMPORTANCE_HIGH
        );
        alertChannel.setDescription("새로운 견적이 접수되면 상단 배너·소리·진동으로 알립니다.");
        alertChannel.enableVibration(true);
        alertChannel.setVibrationPattern(new long[]{0, 300, 120, 300});
        nm.createNotificationChannel(alertChannel);
    }

    public static void showEstimateNotification(Context ctx, String title, String body, String targetUrl, int notifId) {
        ensureChannels(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(ctx, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        if (targetUrl != null && !targetUrl.isEmpty()) {
            openIntent.putExtra("notify_url", targetUrl);
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(ctx, notifId, openIntent, flags);

        Notification notif = new NotificationCompat.Builder(ctx, CHANNEL_NEW_ESTIMATE)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title != null && !title.isEmpty() ? title : "새 견적 접수 알림")
                .setContentText(body != null ? body : "")
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body != null ? body : ""))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();

        try {
            nm.notify(notifId, notif);
        } catch (SecurityException se) {
            se.printStackTrace();
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannels(this);

        tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int status) {
                if (status == TextToSpeech.SUCCESS && tts != null) {
                    int res = tts.setLanguage(Locale.KOREAN);
                    ttsReady = (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED);
                    if (!ttsReady) {
                        tts.setLanguage(Locale.getDefault());
                        ttsReady = true;
                    }
                    tts.setSpeechRate(1.0f);
                    tts.setPitch(1.0f);
                    if (pendingSpeech != null && !pendingSpeech.isEmpty()) {
                        String txt = pendingSpeech;
                        pendingSpeech = null;
                        speakBg(txt);
                    }
                }
            }
        });

        startForegroundNotification();

        scheduler = Executors.newSingleThreadScheduledExecutor();
        scheduler.scheduleWithFixedDelay(new Runnable() {
            @Override
            public void run() {
                pollNotifications();
            }
        }, 5, 25, TimeUnit.SECONDS);
    }

    private void startForegroundNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, flags);

        Notification fgNotif = new NotificationCompat.Builder(this, CHANNEL_BG_MONITOR)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("이사브로스 알림 대기 중")
                .setContentText("새 견적이 접수되면 상단 알림과 음성으로 알려드립니다.")
                .setOngoing(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setContentIntent(pi)
                .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(FG_SERVICE_NOTIF_ID, fgNotif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(FG_SERVICE_NOTIF_ID, fgNotif);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_BG_ENABLED, false)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    private void pollNotifications() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_BG_ENABLED, false)) {
            stopSelf();
            return;
        }
        // 앱이 포그라운드에 있을 때는 웹뷰 AdminNotificationBell이 담당
        if (prefs.getBoolean(KEY_IS_FOREGROUND, false)) {
            return;
        }

        String baseUrl = prefs.getString(KEY_BASE_URL, DEFAULT_BASE_URL);
        if (baseUrl == null || baseUrl.isEmpty()) baseUrl = DEFAULT_BASE_URL;
        if (baseUrl.endsWith("/")) baseUrl = baseUrl.substring(0, baseUrl.length() - 1);

        String cookies = null;
        try {
            cookies = CookieManager.getInstance().getCookie(baseUrl);
        } catch (Exception ignored) {}

        if (cookies == null || cookies.trim().isEmpty()) {
            return;
        }

        HttpURLConnection conn = null;
        try {
            URL url = new URL(baseUrl + "/api/admin/notifications");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("Cookie", cookies);
            conn.setRequestProperty("Accept", "application/json");

            int code = conn.getResponseCode();
            if (code == 401) {
                return;
            }
            if (code != 200) return;

            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                }
            }

            JSONObject json = new JSONObject(sb.toString());
            if (!json.optBoolean("ok", false)) return;
            JSONArray items = json.optJSONArray("items");
            if (items == null || items.length() == 0) return;

            long nowMs = System.currentTimeMillis();
            long cutoffMs = nowMs - 24L * 60L * 60L * 1000L;
            List<JSONObject> unreadList = new ArrayList<>();
            for (int i = 0; i < items.length(); i++) {
                JSONObject it = items.optJSONObject(i);
                if (it != null && !it.optBoolean("read", false)) {
                    unreadList.add(it);
                }
            }
            if (unreadList.isEmpty()) return;

            JSONObject latest = unreadList.get(0);
            String latestId = latest.optString("id", "");
            if (latestId.isEmpty()) return;

            String lastNotifiedId = prefs.getString(KEY_LAST_NOTIFIED_ID, "");
            long lastAlertAt = prefs.getLong(KEY_LAST_ALERT_AT, 0L);
            int remindMinutes = prefs.getInt(KEY_REMIND_MINUTES, 3);

            boolean isNewItem = !latestId.equals(lastNotifiedId);
            boolean isRemindDue = !isNewItem
                    && remindMinutes > 0
                    && lastAlertAt > 0
                    && (nowMs - lastAlertAt) >= remindMinutes * 60L * 1000L;

            if (!isNewItem && !isRemindDue) return;

            String title = latest.optString("title", "새 견적 접수 알림");
            String body = latest.optString("body", "");
            String targetUrl = latest.optString("url", "/");
            String category = latest.optString("category", "");

            String voiceText;
            if (isNewItem) {
                voiceText = buildVoiceText(category, title);
            } else {
                voiceText = unreadList.size() == 1
                        ? "확인하지 않은 견적 요청이 1건 있습니다."
                        : "확인하지 않은 견적 요청이 " + unreadList.size() + "건 있습니다.";
                title = "[미확인 알림] " + title;
            }

            prefs.edit()
                    .putString(KEY_LAST_NOTIFIED_ID, latestId)
                    .putLong(KEY_LAST_ALERT_AT, nowMs)
                    .apply();

            int notifId = Math.abs(latestId.hashCode());
            showEstimateNotification(this, title, body, targetUrl, notifId);
            playChimeAndSpeakBg(voiceText);

        } catch (Exception e) {
            e.printStackTrace();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String buildVoiceText(String category, String title) {
        String customer = "";
        int idx = title.indexOf(']');
        if (idx >= 0 && idx + 1 < title.length()) {
            customer = title.substring(idx + 1).trim();
        }
        String who = customer.isEmpty() ? "" : (" " + customer + ".");
        if ("VISIT_HOME".equals(category)) {
            return "가정이사 방문견적 요청이 들어왔습니다." + who;
        }
        if ("VISIT_OFFICE".equals(category)) {
            return "사무실이사 방문견적 요청이 들어왔습니다." + who;
        }
        return "소형이사 견적 요청이 들어왔습니다." + who;
    }

    private void playChimeAndSpeakBg(final String voiceText) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                try {
                    Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                    if (alarmUri != null) {
                        Ringtone ringtone = RingtoneManager.getRingtone(getApplicationContext(), alarmUri);
                        if (ringtone != null) ringtone.play();
                    }
                } catch (Exception ignored) {}

                if (voiceText != null && !voiceText.isEmpty()) {
                    mainHandler.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            speakBg(voiceText);
                        }
                    }, 550L);
                }
            }
        });
    }

    private void speakBg(String text) {
        if (text == null || text.trim().isEmpty()) return;
        if (tts != null && ttsReady) {
            try {
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "meman_bg_" + System.currentTimeMillis());
            } catch (Exception ignored) {}
        } else {
            pendingSpeech = text;
        }
    }

    @Override
    public void onDestroy() {
        if (scheduler != null) {
            scheduler.shutdownNow();
        }
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

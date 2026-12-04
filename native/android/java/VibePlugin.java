package __PACKAGE__;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Тактильная отдача с точной амплитудой. @capacitor/haptics умеет только свои
// пресеты (Light 110/255, Medium 180/255) и силу не отдаёт, а владелец попросил
// на 20% тише. Поэтому здесь те же рисунки, что у пресетов, с амплитудой 80%:
// отметка 88, удаление 144, отказ 96 → пауза → 200.
// Рисунок: {задержка, вибрация, пауза, вибрация…}; 0 в амплитуде — тишина.
// Длительности — long: так их ждёт VibrationEffect.createWaveform.
@CapacitorPlugin(name = "Vibe")
public class VibePlugin extends Plugin {
    private static final long[] DONE_TIMINGS = {0L, 50L};
    private static final int[] DONE_AMPLITUDES = {0, 88};
    private static final long[] REMOVE_TIMINGS = {0L, 43L};
    private static final int[] REMOVE_AMPLITUDES = {0, 144};
    private static final long[] ERROR_TIMINGS = {0L, 27L, 45L, 50L};
    private static final int[] ERROR_AMPLITUDES = {0, 96, 0, 200};

    @PluginMethod
    public void fire(PluginCall call) {
        String kind = call.getString("kind", "done");
        long[] timings;
        int[] amplitudes;
        if ("remove".equals(kind)) {
            timings = REMOVE_TIMINGS;
            amplitudes = REMOVE_AMPLITUDES;
        } else if ("error".equals(kind)) {
            timings = ERROR_TIMINGS;
            amplitudes = ERROR_AMPLITUDES;
        } else if ("done".equals(kind)) {
            timings = DONE_TIMINGS;
            amplitudes = DONE_AMPLITUDES;
        } else {
            call.reject("неизвестный сигнал: " + kind);
            return;
        }

        vibrate(timings, amplitudes);
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @SuppressWarnings("deprecation")
    private Vibrator vibrator() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager manager = (VibratorManager) getContext().getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return manager == null ? null : manager.getDefaultVibrator();
        }
        return (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
    }

    private void vibrate(long[] timings, int[] amplitudes) {
        Vibrator vibrator = vibrator();
        if (vibrator == null || !vibrator.hasVibrator()) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(timings, amplitudes, -1));
            } else {
                // До Android 8 амплитуды нет: отдаём ту же длительность без пауз.
                long total = 0;
                for (int index = 1; index < timings.length; index += 2) total += timings[index];
                vibrator.vibrate(total);
            }
        } catch (Exception error) {
            // Вибрация — украшение: отказ вибромотора не должен ломать действие.
        }
    }
}

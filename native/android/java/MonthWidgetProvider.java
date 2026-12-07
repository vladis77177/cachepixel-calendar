package __PACKAGE__;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.DateFormatSymbols;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

// Второй виджет: месячная сетка. Данные приходят тем же payload, что и у
// CalendarWidgetProvider; выбранный месяц хранится отдельно на каждый экземпляр.
public class MonthWidgetProvider extends AppWidgetProvider {
    private static final String KEY_MONTH_INDEX = "month_index_";
    private static final String EXTRA_DELTA = "delta";
    private static final int ROWS = 6;
    private static final int COLS = 7;

    private static final int[] ROW_IDS = {
            R.id.month_row_0, R.id.month_row_1, R.id.month_row_2,
            R.id.month_row_3, R.id.month_row_4, R.id.month_row_5
    };
    private static final int[] CELL_IDS = {
            R.id.cell_00, R.id.cell_01, R.id.cell_02, R.id.cell_03, R.id.cell_04, R.id.cell_05, R.id.cell_06,
            R.id.cell_10, R.id.cell_11, R.id.cell_12, R.id.cell_13, R.id.cell_14, R.id.cell_15, R.id.cell_16,
            R.id.cell_20, R.id.cell_21, R.id.cell_22, R.id.cell_23, R.id.cell_24, R.id.cell_25, R.id.cell_26,
            R.id.cell_30, R.id.cell_31, R.id.cell_32, R.id.cell_33, R.id.cell_34, R.id.cell_35, R.id.cell_36,
            R.id.cell_40, R.id.cell_41, R.id.cell_42, R.id.cell_43, R.id.cell_44, R.id.cell_45, R.id.cell_46,
            R.id.cell_50, R.id.cell_51, R.id.cell_52, R.id.cell_53, R.id.cell_54, R.id.cell_55, R.id.cell_56
    };
    private static final int[] DAY_IDS = {
            R.id.day_00, R.id.day_01, R.id.day_02, R.id.day_03, R.id.day_04, R.id.day_05, R.id.day_06,
            R.id.day_10, R.id.day_11, R.id.day_12, R.id.day_13, R.id.day_14, R.id.day_15, R.id.day_16,
            R.id.day_20, R.id.day_21, R.id.day_22, R.id.day_23, R.id.day_24, R.id.day_25, R.id.day_26,
            R.id.day_30, R.id.day_31, R.id.day_32, R.id.day_33, R.id.day_34, R.id.day_35, R.id.day_36,
            R.id.day_40, R.id.day_41, R.id.day_42, R.id.day_43, R.id.day_44, R.id.day_45, R.id.day_46,
            R.id.day_50, R.id.day_51, R.id.day_52, R.id.day_53, R.id.day_54, R.id.day_55, R.id.day_56
    };
    private static final int[] CHIP_A_IDS = {
            R.id.chip_a_00, R.id.chip_a_01, R.id.chip_a_02, R.id.chip_a_03, R.id.chip_a_04, R.id.chip_a_05, R.id.chip_a_06,
            R.id.chip_a_10, R.id.chip_a_11, R.id.chip_a_12, R.id.chip_a_13, R.id.chip_a_14, R.id.chip_a_15, R.id.chip_a_16,
            R.id.chip_a_20, R.id.chip_a_21, R.id.chip_a_22, R.id.chip_a_23, R.id.chip_a_24, R.id.chip_a_25, R.id.chip_a_26,
            R.id.chip_a_30, R.id.chip_a_31, R.id.chip_a_32, R.id.chip_a_33, R.id.chip_a_34, R.id.chip_a_35, R.id.chip_a_36,
            R.id.chip_a_40, R.id.chip_a_41, R.id.chip_a_42, R.id.chip_a_43, R.id.chip_a_44, R.id.chip_a_45, R.id.chip_a_46,
            R.id.chip_a_50, R.id.chip_a_51, R.id.chip_a_52, R.id.chip_a_53, R.id.chip_a_54, R.id.chip_a_55, R.id.chip_a_56
    };
    private static final int[] CHIP_B_IDS = {
            R.id.chip_b_00, R.id.chip_b_01, R.id.chip_b_02, R.id.chip_b_03, R.id.chip_b_04, R.id.chip_b_05, R.id.chip_b_06,
            R.id.chip_b_10, R.id.chip_b_11, R.id.chip_b_12, R.id.chip_b_13, R.id.chip_b_14, R.id.chip_b_15, R.id.chip_b_16,
            R.id.chip_b_20, R.id.chip_b_21, R.id.chip_b_22, R.id.chip_b_23, R.id.chip_b_24, R.id.chip_b_25, R.id.chip_b_26,
            R.id.chip_b_30, R.id.chip_b_31, R.id.chip_b_32, R.id.chip_b_33, R.id.chip_b_34, R.id.chip_b_35, R.id.chip_b_36,
            R.id.chip_b_40, R.id.chip_b_41, R.id.chip_b_42, R.id.chip_b_43, R.id.chip_b_44, R.id.chip_b_45, R.id.chip_b_46,
            R.id.chip_b_50, R.id.chip_b_51, R.id.chip_b_52, R.id.chip_b_53, R.id.chip_b_54, R.id.chip_b_55, R.id.chip_b_56
    };
    private static final int[] WEEKDAY_IDS = {
            R.id.month_weekday_0, R.id.month_weekday_1, R.id.month_weekday_2, R.id.month_weekday_3,
            R.id.month_weekday_4, R.id.month_weekday_5, R.id.month_weekday_6
    };

    static String navAction(Context context) {
        return context.getPackageName() + ".WIDGET_MONTH_NAV";
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent == null ? "" : intent.getAction();
        if (navAction(context).equals(action)) {
            navigate(context, intent);
        } else if (Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            updateAll(context);
        }
    }

    // Стрелки листают только три месяца из payload (прошлый/текущий/следующий);
    // за пределами 0..2 индекс не меняется.
    private static void navigate(Context context, Intent intent) {
        int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return;
        int delta = intent.getIntExtra(EXTRA_DELTA, 0);
        SharedPreferences prefs = context.getSharedPreferences(CalendarWidgetProvider.PREFS, Context.MODE_PRIVATE);
        String key = KEY_MONTH_INDEX + widgetId;
        int current = prefs.getInt(key, 1);
        int next = Math.max(0, Math.min(2, current + delta));
        if (next != current) {
            prefs.edit().putInt(key, next).apply();
        }
        updateWidget(context, AppWidgetManager.getInstance(context), widgetId);
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, MonthWidgetProvider.class));
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    private static boolean isNight(String sky, String phase) {
        if (sky == null || sky.isEmpty() || "auto".equals(sky)) {
            Calendar now = Calendar.getInstance();
            int hour = now.get(Calendar.HOUR_OF_DAY);
            return hour >= 21 || hour < 5;
        }
        return "night".equals(phase);
    }

    private static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(CalendarWidgetProvider.PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(CalendarWidgetProvider.KEY_PAYLOAD, "");
        String phase = "day";
        String sky = "auto";
        int weekStart = 1;
        JSONArray weekdays = null;
        JSONArray months = null;

        try {
            JSONObject payload = new JSONObject(raw);
            phase = payload.optString("phase", "day");
            sky = payload.optString("sky", "auto");
            weekStart = payload.optInt("weekStart", 1);
            weekdays = payload.optJSONArray("weekdays");
            months = payload.optJSONArray("months");
        } catch (Exception error) {
            // Пустой или повреждённый payload: ниже соберём сетку-заглушку текущего месяца.
        }

        int index = Math.max(0, Math.min(2, prefs.getInt(KEY_MONTH_INDEX + widgetId, 1)));
        JSONObject month = months == null ? null : months.optJSONObject(index);
        if (month == null || month.optJSONArray("weeks") == null) {
            month = fallbackMonth(weekStart);
        }

        boolean night = isNight(sky, phase);
        String packageName = context.getPackageName();
        RemoteViews views = new RemoteViews(packageName,
                night ? R.layout.calendar_widget_month_night : R.layout.calendar_widget_month);

        views.setTextViewText(R.id.month_label, month.optString("label", ""));
        String[] shortWeekdays = DateFormatSymbols.getInstance(Locale.getDefault()).getShortWeekdays();
        for (int column = 0; column < COLS; column += 1) {
            String name = weekdays == null ? "" : weekdays.optString(column, "");
            if (name.isEmpty()) {
                // Calendar: воскресенье = 1. weekStart: 1 — понедельник, 0 — воскресенье.
                int calendarDow = weekStart == 0 ? (column % 7) + 1 : ((column + 1) % 7) + 1;
                name = shortWeekdays[calendarDow];
            }
            views.setTextViewText(WEEKDAY_IDS[column], name);
        }

        JSONArray weeks = month.optJSONArray("weeks");
        if (weeks == null) weeks = new JSONArray();
        int rowCount = Math.min(weeks.length(), ROWS);
        for (int row = 0; row < ROWS; row += 1) {
            if (row >= rowCount) {
                views.setViewVisibility(ROW_IDS[row], View.GONE);
                continue;
            }
            views.setViewVisibility(ROW_IDS[row], View.VISIBLE);
            JSONArray cells = weeks.optJSONArray(row);
            for (int column = 0; column < COLS; column += 1) {
                JSONObject cell = cells == null ? null : cells.optJSONObject(column);
                renderCell(context, views, widgetId, row * COLS + column, cell, night);
            }
        }

        // Стрелки — broadcast на себя с явным ComponentName, у каждого экземпляра свой код.
        views.setOnClickPendingIntent(R.id.month_prev, navPending(context, widgetId, -1));
        views.setOnClickPendingIntent(R.id.month_next, navPending(context, widgetId, 1));

        Intent addIntent = new Intent(context, MainActivity.class);
        addIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        addIntent.putExtra("quick_add", "today");
        views.setOnClickPendingIntent(R.id.month_add, PendingIntent.getActivity(
                context, widgetId * 100 + 3, addIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        manager.updateAppWidget(widgetId, views);
    }

    private static PendingIntent navPending(Context context, int widgetId, int delta) {
        Intent intent = new Intent(context, MonthWidgetProvider.class);
        intent.setAction(navAction(context));
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        intent.putExtra(EXTRA_DELTA, delta);
        return PendingIntent.getBroadcast(
                context,
                widgetId * 100 + (delta < 0 ? 1 : 2),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void renderCell(Context context, RemoteViews views, int widgetId,
                                   int slot, JSONObject cell, boolean night) {
        int cellId = CELL_IDS[slot];
        if (cell == null) {
            views.setTextViewText(DAY_IDS[slot], "");
            views.setViewVisibility(CHIP_A_IDS[slot], View.GONE);
            views.setViewVisibility(CHIP_B_IDS[slot], View.GONE);
            views.setInt(cellId, "setBackgroundResource",
                    night ? R.drawable.month_cell_out_night : R.drawable.month_cell_out);
            return;
        }

        boolean in = cell.optBoolean("in", true);
        boolean today = cell.optBoolean("today", false);
        boolean weekend = cell.optBoolean("we", false);
        boolean holiday = cell.optBoolean("hol", false);
        int day = cell.optInt("d", 0);
        views.setTextViewText(DAY_IDS[slot], day == 0 ? "" : String.valueOf(day));

        int background;
        if (today) {
            background = night ? R.drawable.month_cell_today_night : R.drawable.month_cell_today;
        } else if (!in) {
            background = night ? R.drawable.month_cell_out_night : R.drawable.month_cell_out;
        } else {
            background = night ? R.drawable.month_cell_night : R.drawable.month_cell;
        }
        views.setInt(cellId, "setBackgroundResource", background);

        int ink;
        if (!in) {
            ink = night ? 0xFF6D7C99 : 0xFF9A8B74;
        } else if (weekend || holiday) {
            ink = night ? 0xFFFFB0A4 : 0xFF9C3329;
        } else {
            ink = night ? 0xFFF3E8CE : 0xFF17310F;
        }
        views.setTextColor(DAY_IDS[slot], ink);

        JSONArray chips = cell.optJSONArray("chips");
        renderChip(views, CHIP_A_IDS[slot], chips == null ? null : chips.optJSONObject(0), night);
        renderChip(views, CHIP_B_IDS[slot], chips == null ? null : chips.optJSONObject(1), night);

        String iso = cell.optString("iso", "");
        if (!iso.isEmpty()) {
            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            launchIntent.putExtra("date", iso);
            PendingIntent pending = PendingIntent.getActivity(
                    context,
                    widgetId * 100 + 10 + slot,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            views.setOnClickPendingIntent(cellId, pending);
        }
    }

    private static void renderChip(RemoteViews views, int chipId, JSONObject chip, boolean night) {
        String text = chip == null ? "" : chip.optString("t", "");
        if (text.isEmpty()) {
            views.setViewVisibility(chipId, View.GONE);
            return;
        }
        views.setViewVisibility(chipId, View.VISIBLE);
        views.setTextViewText(chipId, text);
        String kind = chip.optString("k", "task");
        int background;
        int color;
        if ("series".equals(kind)) {
            background = night ? R.drawable.month_chip_series_night : R.drawable.month_chip_series;
            color = night ? 0xFFA9D89A : 0xFF2F5C21;
        } else if ("holiday".equals(kind)) {
            background = night ? R.drawable.month_chip_holiday_night : R.drawable.month_chip_holiday;
            color = night ? 0xFFFFB0A4 : 0xFF9C3329;
        } else {
            background = night ? R.drawable.month_chip_task_night : R.drawable.month_chip_task;
            color = night ? 0xFFA9B4C9 : 0xFF70573B;
        }
        views.setInt(chipId, "setBackgroundResource", background);
        views.setTextColor(chipId, color);
    }

    // Заглушка без payload: сетка текущего месяца без событий, чтобы виджет не падал
    // и не показывал пустой прямоугольник до первой синхронизации.
    private static JSONObject fallbackMonth(int weekStart) {
        Calendar today = Calendar.getInstance();
        String todayIso = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(today.getTime());
        int year = today.get(Calendar.YEAR);
        int monthOfYear = today.get(Calendar.MONTH);

        Calendar cursor = Calendar.getInstance();
        cursor.clear();
        cursor.set(year, monthOfYear, 1);
        int firstDow = weekStart == 0 ? Calendar.SUNDAY : Calendar.MONDAY;
        int offset = (cursor.get(Calendar.DAY_OF_WEEK) - firstDow + 7) % 7;
        int daysInMonth = cursor.getActualMaximum(Calendar.DAY_OF_MONTH);
        int totalCells = ((offset + daysInMonth + 6) / 7) * 7;
        cursor.add(Calendar.DAY_OF_MONTH, -offset);

        SimpleDateFormat isoFormat = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        JSONArray weeks = new JSONArray();
        for (int index = 0; index < totalCells; index += 7) {
            JSONArray row = new JSONArray();
            for (int day = 0; day < COLS; day += 1) {
                String iso = isoFormat.format(cursor.getTime());
                int dow = cursor.get(Calendar.DAY_OF_WEEK);
                JSONObject cell = new JSONObject();
                try {
                    cell.put("d", cursor.get(Calendar.DAY_OF_MONTH));
                    cell.put("iso", iso);
                    cell.put("in", cursor.get(Calendar.MONTH) == monthOfYear);
                    cell.put("today", iso.equals(todayIso));
                    cell.put("we", dow == Calendar.SATURDAY || dow == Calendar.SUNDAY);
                    cell.put("hol", false);
                    cell.put("chips", new JSONArray());
                } catch (Exception error) {
                    // JSONObject.put с не-null значениями не бросает; ветка для компилятора.
                }
                row.put(cell);
                cursor.add(Calendar.DAY_OF_MONTH, 1);
            }
            weeks.put(row);
        }

        JSONObject month = new JSONObject();
        try {
            month.put("label", DateFormatSymbols.getInstance(Locale.getDefault()).getMonths()[monthOfYear]);
            month.put("weeks", weeks);
        } catch (Exception error) {
            // См. выше.
        }
        return month;
    }
}
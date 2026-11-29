package com.DannyU.auction_engine.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Month;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.TemporalAdjusters;
import java.util.List;

// The yearly shopping events in Romania, as campaigns: dates are whole days in Bucharest time, stored in UTC like
// every other date in the app. Orthodox Easter is computed (Meeus' Julian algorithm + 13 days, valid 1900-2099).
public final class SeasonalCalendar {

    static final ZoneId BUCHAREST = ZoneId.of("Europe/Bucharest");

    public record Event(String slug, String name, String theme, String description, LocalDateTime startsAt, LocalDateTime endsAt,
                        int maxDiscount) {
    }

    private SeasonalCalendar() {
    }

    public static List<Event> forYear(int year) {
        LocalDate easter = orthodoxEaster(year);
        // Black Friday: the fourth Friday of November, until Cyber Monday
        LocalDate blackFriday = LocalDate.of(year, Month.NOVEMBER, 1).with(TemporalAdjusters.dayOfWeekInMonth(4, DayOfWeek.FRIDAY));
        return List.of(
                event("dragobete-" + year, "Valentine's si Dragobete", "VALENTINE",
                        "Cadouri pentru cei dragi, de Valentine's Day pana de Dragobete.",
                        LocalDate.of(year, 2, 10), LocalDate.of(year, 2, 24), 50),
                event("martisor-" + year, "Martisor si 8 Martie", "WOMEN_DAY",
                        "Bijuterii, flori si cadouri pentru inceputul primaverii.",
                        LocalDate.of(year, 2, 27), LocalDate.of(year, 3, 8), 50),
                event("paste-" + year, "Reduceri de Paste", "EASTER",
                        "Saptamana dinaintea Pastelui: pentru casa, masa de sarbatoare si cadouri.",
                        easter.minusDays(9), easter.plusDays(1), 50),
                event("1-iunie-" + year, "Ziua Copilului", "CHILDREN_DAY",
                        "Jucarii, carti si sport pentru cei mici, pana pe 1 Iunie.",
                        LocalDate.of(year, 5, 25), LocalDate.of(year, 6, 1), 50),
                event("scoala-" + year, "Inapoi la scoala", "BACK_TO_SCHOOL",
                        "Laptopuri, ghiozdane, carti si tot ce trebuie pentru noul an scolar.",
                        LocalDate.of(year, 9, 1), LocalDate.of(year, 9, 14), 50),
                event("black-friday-" + year, "Black Friday", "BLACK_FRIDAY",
                        "Cele mai mari reduceri ale anului, de vineri pana luni (Cyber Monday).",
                        blackFriday, blackFriday.plusDays(3), 70),
                event("craciun-" + year, "Cadouri de Craciun", "CHRISTMAS",
                        "Tot decembrie, pana in Ajun: cadouri pentru toata familia.",
                        LocalDate.of(year, 12, 1), LocalDate.of(year, 12, 24), 50));
    }

    // Orthodox Easter Sunday as a Gregorian date
    public static LocalDate orthodoxEaster(int year) {
        int a = year % 4;
        int b = year % 7;
        int c = year % 19;
        int d = (19 * c + 15) % 30;
        int e = (2 * a + 4 * b - d + 34) % 7;
        int month = (d + e + 114) / 31;
        int day = (d + e + 114) % 31 + 1;
        return LocalDate.of(year, month, day).plusDays(13);
    }

    // From the first day 00:00 to the last day 23:59:59, Bucharest time, as UTC
    private static Event event(String slug, String name, String theme, String description, LocalDate first, LocalDate last, int maxDiscount) {
        return new Event(slug, name, theme, description, utc(first.atStartOfDay()), utc(last.plusDays(1).atStartOfDay()).minusSeconds(1), maxDiscount);
    }

    static LocalDateTime utc(LocalDateTime bucharest) {
        return bucharest.atZone(BUCHAREST).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
    }
}

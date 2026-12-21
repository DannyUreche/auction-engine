package com.DannyU.auction_engine.service;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;

// One email of the site, written once and rendered twice: as plain text and as HTML in the site's yellow-and-black look
// (since 2026-12-21; before it a dark glass receipt on the purple aurora): a narrow black receipt with a white contour
// on a yellow page, the logo, an optional item photo in a yellow frame, a yellow stamp, monospace rows, a yellow TOTAL
// and a yellow button with black text. Email clients ignore <style> blocks and most modern CSS, so the HTML is tables with inline styles only.
// Everything that comes from users (item names, usernames, messages) is HTML-escaped.
public final class EmailLetter {

    private static final String[] MONTHS = {"ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august",
            "septembrie", "octombrie", "noiembrie", "decembrie"};

    private static final String SANS = "font-family:'Segoe UI',Inter,Helvetica,Arial,sans-serif;";
    private static final String MONO = "font-family:Consolas,'Courier New',monospace;";
    private static final String YELLOW = "#ffd100";
    private static final String INK = "#000000";
    private static final String MUTED = "#a3a3a3";
    private static final String LINE = "rgba(255,209,0,0.5)";

    private final String greeting;
    private String kicker;
    private String stamp;
    private String photoPath;
    private String title;
    private final List<String> paragraphs = new ArrayList<>();
    private String code;
    private final List<String[]> rows = new ArrayList<>();
    private String[] total;
    private String hash;
    private String buttonLabel;
    private String buttonUrl;
    private final List<String> notes = new ArrayList<>();
    private String reason = "Primesti acest email pentru ca ai un cont pe Licitatii.live.";

    private EmailLetter(String username) {
        this.greeting = username == null ? null : "Salut, " + username + "!";
    }

    // username = the greeting ("Salut, ana!"); null for none
    public static EmailLetter to(String username) {
        return new EmailLetter(username);
    }

    // A small monospace line under the logo, e.g. "CHITANTA DE VANZARE #12"; the current date is added under it
    public EmailLetter kicker(String text) {
        this.kicker = text;
        return this;
    }

    // A golden stamp like "ADJUDECAT"
    public EmailLetter stamp(String text) {
        this.stamp = text;
        return this;
    }

    // The item's photo, as the site path ("/api/images/x.jpg"); null for none
    public EmailLetter photo(String path) {
        this.photoPath = path;
        return this;
    }

    public EmailLetter title(String text) {
        this.title = text;
        return this;
    }

    public EmailLetter paragraph(String text) {
        paragraphs.add(text);
        return this;
    }

    // A one-time code shown big (login codes)
    public EmailLetter code(String text) {
        this.code = text;
        return this;
    }

    public EmailLetter row(String label, String value) {
        if (value != null && !value.isBlank()) {
            rows.add(new String[]{label, value});
        }
        return this;
    }

    // The golden line under the rows, e.g. ("TOTAL", "4.300,00 RON")
    public EmailLetter total(String label, String value) {
        this.total = new String[]{label, value};
        return this;
    }

    // SHA-256 of the item's last bid (the verifiable bid history); shown shortened
    public EmailLetter verified(String bidHash) {
        this.hash = bidHash;
        return this;
    }

    public EmailLetter button(String label, String url) {
        this.buttonLabel = label;
        this.buttonUrl = url;
        return this;
    }

    // Small monospace print at the bottom of the receipt
    public EmailLetter note(String text) {
        notes.add(text);
        return this;
    }

    // Why the recipient gets this email (under the receipt)
    public EmailLetter reason(String text) {
        this.reason = text;
        return this;
    }

    // ---------- Plain text ----------

    public String text() {
        StringBuilder out = new StringBuilder();
        if (greeting != null) {
            out.append(greeting).append("\n\n");
        }
        if (title != null) {
            out.append(title).append("\n\n");
        }
        if (code != null) {
            out.append("    ").append(code).append("\n\n");
        }
        paragraphs.forEach(p -> out.append(p).append("\n\n"));
        rows.forEach(r -> out.append(r[0]).append(": ").append(r[1]).append('\n'));
        if (total != null) {
            out.append(total[0]).append(": ").append(total[1]).append('\n');
        }
        if (!rows.isEmpty() || total != null) {
            out.append('\n');
        }
        if (hash != null) {
            out.append("Istoric verificat (SHA-256): ").append(hash).append("\n\n");
        }
        if (buttonUrl != null) {
            out.append(buttonLabel).append(": ").append(buttonUrl).append("\n\n");
        }
        notes.forEach(n -> out.append(n).append('\n'));
        if (!notes.isEmpty()) {
            out.append('\n');
        }
        return out.append("-- \nLicitatii.live").toString();
    }

    // ---------- HTML ----------

    public String html(String baseUrl) {
        StringBuilder card = new StringBuilder();
        card.append("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:0 auto;\"><tr>")
                .append("<td style=\"padding-right:10px;\"><img src=\"").append(esc(baseUrl)).append("/icon-192.png\" width=\"38\" height=\"38\" alt=\"\" style=\"display:block;border-radius:10px;\"></td>")
                .append("<td style=\"").append(SANS).append("font-size:18px;font-weight:800;color:#ffffff;\">Licitatii<span style=\"color:" + YELLOW + ";\">.live</span></td></tr></table>");
        card.append("<div style=\"").append(MONO).append("font-size:12px;line-height:1.5;color:" + MUTED + ";margin-top:12px;\">");
        if (kicker != null) {
            card.append(esc(kicker)).append("<br>");
        }
        card.append(esc(today())).append("</div>");
        if (photoPath != null) {
            card.append("<div style=\"padding:4px;border-radius:16px;background:").append(YELLOW).append(";width:208px;margin:16px auto 0;\">")
                    .append("<img src=\"").append(esc(baseUrl + photoPath)).append("?size=thumb\" width=\"200\" alt=\"\" style=\"display:block;width:200px;border-radius:14px;\"></div>");
        }
        if (stamp != null) {
            card.append("<div style=\"margin-top:16px;\"><span style=\"display:inline-block;background:").append(YELLOW).append(";color:").append(INK).append(";").append(MONO)
                    .append("font-size:14px;font-weight:700;letter-spacing:3px;padding:4px 12px;border-radius:8px;\">").append(esc(stamp)).append("</span></div>");
        }
        if (title != null) {
            card.append("<div style=\"").append(SANS).append("font-size:20px;font-weight:800;line-height:1.3;color:#ffffff;margin-top:14px;\">").append(esc(title)).append("</div>");
        }
        // greeting, then the code (if any), then the text explaining it
        String paragraph = SANS + "font-size:14px;line-height:1.6;color:#e5e5e5;text-align:left;";
        if (greeting != null) {
            card.append("<p style=\"").append(paragraph).append("margin:14px 0 0;font-weight:700;color:#ffffff;\">").append(esc(greeting)).append("</p>");
        }
        if (code != null) {
            card.append("<div style=\"margin:12px 0 4px;padding:14px;border-radius:12px;border:1px solid ").append(LINE).append(";background:rgba(255,209,0,0.08);")
                    .append(MONO).append("font-size:34px;font-weight:700;letter-spacing:8px;color:").append(YELLOW).append(";\">").append(esc(code)).append("</div>");
        }
        paragraphs.forEach(p -> card.append("<p style=\"").append(paragraph).append("margin:10px 0 0;\">").append(esc(p)).append("</p>"));
        if (!rows.isEmpty() || total != null) {
            card.append(dash());
            if (!rows.isEmpty()) {
                card.append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\">");
                for (String[] row : rows) {
                    card.append("<tr><td valign=\"top\" style=\"padding:5px 10px 5px 0;").append(MONO).append("font-size:12px;color:" + MUTED + ";text-align:left;white-space:nowrap;\">")
                            .append(esc(row[0].toUpperCase())).append("</td><td align=\"right\" style=\"padding:5px 0;").append(MONO)
                            .append("font-size:13px;font-weight:700;color:#ffffff;text-align:right;\">").append(esc(row[1])).append("</td></tr>");
                }
                card.append("</table>");
            }
            if (total != null) {
                if (!rows.isEmpty()) {
                    card.append(dash());
                }
                card.append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr><td style=\"").append(MONO)
                        .append("font-size:17px;font-weight:700;color:#ffffff;text-align:left;\">").append(esc(total[0].toUpperCase())).append("</td><td align=\"right\" style=\"")
                        .append(MONO).append("font-size:22px;font-weight:700;color:" + YELLOW + ";text-align:right;\">").append(esc(total[1])).append("</td></tr></table>");
            }
        }
        if (hash != null) {
            card.append("<div style=\"margin-top:14px;background:rgba(16,185,129,0.16);border-radius:10px;padding:10px 12px;").append(MONO)
                    .append("font-size:11px;line-height:1.6;color:#a7f3d0;text-align:left;\">&#10003; Istoric verificat (SHA-256)<br>").append(esc(shortHash(hash))).append("</div>");
        }
        if (!notes.isEmpty()) {
            card.append("<div style=\"margin-top:12px;").append(MONO).append("font-size:11px;line-height:1.6;color:" + MUTED + ";text-align:left;word-break:break-word;overflow-wrap:anywhere;\">");
            notes.forEach(n -> card.append(esc(n)).append("<br>"));
            card.append("</div>");
        }
        if (buttonUrl != null) {
            card.append("<div style=\"margin-top:20px;\"><a href=\"").append(esc(buttonUrl)).append("\" style=\"display:inline-block;padding:13px 26px;border-radius:10px;")
                    .append("background:").append(YELLOW).append(";color:").append(INK).append(";").append(MONO).append("font-size:15px;font-weight:700;text-decoration:none;\">").append(esc(buttonLabel)).append("</a></div>");
        }

        return "<!DOCTYPE html><html lang=\"ro\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\">"
                + "<meta name=\"color-scheme\" content=\"dark light\"><title>Licitatii.live</title></head>"
                + "<body style=\"margin:0;padding:0;background:" + YELLOW + ";\">"
                + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:" + YELLOW + ";\"><tr><td align=\"center\" style=\"padding:28px 10px;\">"
                + "<table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"width:100%;max-width:600px;" + SANS + "\">"
                + "<tr><td align=\"center\" style=\"padding:0 6px;\">"
                + "<table role=\"presentation\" width=\"440\" cellpadding=\"0\" cellspacing=\"0\" style=\"width:100%;max-width:440px;background:" + INK + ";border:2px solid #ffffff;border-radius:18px;box-shadow:0 0 0 2px " + INK + ";\">"
                + "<tr><td align=\"center\" style=\"padding:24px 22px;text-align:center;\">" + card + "</td></tr></table></td></tr>"
                + "<tr><td align=\"center\" style=\"padding:18px 20px 0;font-size:12px;line-height:1.6;color:rgba(0,0,0,0.72);\">" + esc(reason) + "<br>"
                + "<a href=\"" + esc(baseUrl) + "\" style=\"color:#000000;text-decoration:underline;font-weight:700;\">" + esc(baseUrl.replaceFirst("^https?://", "")) + "</a></td></tr>"
                + "</table></td></tr></table></body></html>";
    }

    private static String dash() {
        return "<div style=\"border-top:2px dashed " + LINE + ";margin:12px 0 8px;font-size:0;line-height:0;\">&nbsp;</div>";
    }

    // "3f9a61c2 b07e4d18 ... 9e55a2c0"
    static String shortHash(String hash) {
        return hash.length() <= 24 ? hash : hash.substring(0, 8) + " " + hash.substring(8, 16) + " ... " + hash.substring(hash.length() - 8);
    }

    // "4 DECEMBRIE 2026, 13:20" in Romanian time
    static String today() {
        ZonedDateTime now = ZonedDateTime.now(ZoneId.of("Europe/Bucharest"));
        return String.format("%d %s %d, %02d:%02d", now.getDayOfMonth(), MONTHS[now.getMonthValue() - 1].toUpperCase(), now.getYear(),
                now.getHour(), now.getMinute());
    }

    // "4.300,00 RON"
    public static String money(java.math.BigDecimal amount) {
        java.text.DecimalFormat format = new java.text.DecimalFormat("#,##0.00", java.text.DecimalFormatSymbols.getInstance(java.util.Locale.of("ro", "RO")));
        return format.format(amount) + " RON";
    }

    static String esc(String text) {
        if (text == null) {
            return "";
        }
        StringBuilder out = new StringBuilder(text.length() + 16);
        for (char c : text.toCharArray()) {
            switch (c) {
                case '&' -> out.append("&amp;");
                case '<' -> out.append("&lt;");
                case '>' -> out.append("&gt;");
                case '"' -> out.append("&quot;");
                case '\'' -> out.append("&#39;");
                default -> out.append(c);
            }
        }
        return out.toString();
    }
}

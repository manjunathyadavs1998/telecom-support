package com.telecom.support.analytics;

import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * Pure CSV formatting for the case export (design 05-business backend §3.1 Format, Injection; RFC 4180, OWASP CSV injection):
 * UTF-8 with a BOM, CRLF line ends, a cell starting with {@code = + - @}, TAB or CR is prefixed with {@code '}, and a cell
 * holding {@code , " CR LF} is quoted with {@code "} doubled. Nulls are empty cells.
 */
final class CsvWriter {

    /** The UTF-8 byte order mark, so spreadsheets read the file as UTF-8. */
    static final byte[] BOM = {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};

    private CsvWriter() {}

    /** One CSV line (with CRLF) as UTF-8 bytes. */
    static byte[] line(List<String> cells) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < cells.size(); i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(cell(cells.get(i)));
        }
        sb.append("\r\n");
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    static String cell(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        String v = value;
        char first = v.charAt(0);
        if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r') {
            v = "'" + v;
        }
        if (v.indexOf(',') >= 0 || v.indexOf('"') >= 0 || v.indexOf('\r') >= 0 || v.indexOf('\n') >= 0) {
            v = '"' + v.replace("\"", "\"\"") + '"';
        }
        return v;
    }
}

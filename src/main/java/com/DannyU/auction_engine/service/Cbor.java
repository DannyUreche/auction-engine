package com.DannyU.auction_engine.service;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// A minimal CBOR decoder (RFC 8949), enough for WebAuthn: unsigned/negative integers (as Long), byte strings
// (byte[]), text (String), arrays (List), maps (Map) and true/false/null. No floats, tags or indefinite lengths,
// which WebAuthn authenticators don't use in the parts we read. Like Totp, written here instead of a library.
public final class Cbor {

    private final byte[] data;
    private int position;

    private Cbor(byte[] data, int position) {
        this.data = data;
        this.position = position;
    }

    public static Object decode(byte[] data) {
        return new Cbor(data, 0).next();
    }

    // Decodes one item starting at offset; result[1] = the offset right after it (authData has bytes after the key)
    public static Object[] decodeAt(byte[] data, int offset) {
        Cbor cbor = new Cbor(data, offset);
        Object value = cbor.next();
        return new Object[]{value, cbor.position};
    }

    private Object next() {
        int initial = read();
        int major = initial >>> 5;
        int info = initial & 0x1F;
        if (major == 7) {
            return switch (info) {
                case 20 -> false;
                case 21 -> true;
                case 22, 23 -> null;
                default -> throw new IllegalArgumentException("CBOR: tip neacceptat");
            };
        }
        long length = argument(info);
        return switch (major) {
            case 0 -> length;
            case 1 -> -1 - length;
            case 2 -> bytes(length);
            case 3 -> new String(bytes(length), StandardCharsets.UTF_8);
            case 4 -> {
                List<Object> list = new ArrayList<>();
                for (long i = 0; i < length; i++) {
                    list.add(next());
                }
                yield list;
            }
            case 5 -> {
                Map<Object, Object> map = new LinkedHashMap<>();
                for (long i = 0; i < length; i++) {
                    map.put(next(), next());
                }
                yield map;
            }
            default -> throw new IllegalArgumentException("CBOR: tip neacceptat");
        };
    }

    private long argument(int info) {
        if (info < 24) {
            return info;
        }
        int size = switch (info) {
            case 24 -> 1;
            case 25 -> 2;
            case 26 -> 4;
            case 27 -> 8;
            default -> throw new IllegalArgumentException("CBOR: lungime neacceptata");
        };
        BigInteger value = new BigInteger(1, bytes(size));
        if (value.bitLength() > 62) {
            throw new IllegalArgumentException("CBOR: numar prea mare");
        }
        return value.longValue();
    }

    private byte[] bytes(long length) {
        if (length < 0 || position + length > data.length) {
            throw new IllegalArgumentException("CBOR: date incomplete");
        }
        byte[] out = new byte[(int) length];
        System.arraycopy(data, position, out, 0, (int) length);
        position += (int) length;
        return out;
    }

    private int read() {
        if (position >= data.length) {
            throw new IllegalArgumentException("CBOR: date incomplete");
        }
        return data[position++] & 0xFF;
    }
}

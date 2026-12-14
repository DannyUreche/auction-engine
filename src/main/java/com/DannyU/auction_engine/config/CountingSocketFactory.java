package com.DannyU.auction_engine.config;

import com.DannyU.auction_engine.service.DbTraffic;

import javax.net.SocketFactory;
import java.io.FilterInputStream;
import java.io.FilterOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;

// Socket factory for the PostgreSQL driver (spring.datasource.hikari.data-source-properties.socketFactory): plain
// sockets whose streams count every byte (DbTraffic). TLS is layered on top of this socket by the driver and reads
// through these same streams, so the counts include the encryption overhead, like the transfer the database bills.
public class CountingSocketFactory extends SocketFactory {

    // The driver creates an unconnected socket and connects it itself
    @Override
    public Socket createSocket() {
        return new CountingSocket();
    }

    @Override
    public Socket createSocket(String host, int port) throws IOException {
        Socket socket = new CountingSocket();
        socket.connect(new java.net.InetSocketAddress(host, port));
        return socket;
    }

    @Override
    public Socket createSocket(String host, int port, InetAddress localHost, int localPort) throws IOException {
        Socket socket = new CountingSocket();
        socket.bind(new java.net.InetSocketAddress(localHost, localPort));
        socket.connect(new java.net.InetSocketAddress(host, port));
        return socket;
    }

    @Override
    public Socket createSocket(InetAddress host, int port) throws IOException {
        Socket socket = new CountingSocket();
        socket.connect(new java.net.InetSocketAddress(host, port));
        return socket;
    }

    @Override
    public Socket createSocket(InetAddress address, int port, InetAddress localAddress, int localPort) throws IOException {
        Socket socket = new CountingSocket();
        socket.bind(new java.net.InetSocketAddress(localAddress, localPort));
        socket.connect(new java.net.InetSocketAddress(address, port));
        return socket;
    }

    static final class CountingSocket extends Socket {
        @Override
        public InputStream getInputStream() throws IOException {
            return new CountingInputStream(super.getInputStream());
        }

        @Override
        public OutputStream getOutputStream() throws IOException {
            return new CountingOutputStream(super.getOutputStream());
        }
    }

    static final class CountingInputStream extends FilterInputStream {
        CountingInputStream(InputStream in) {
            super(in);
        }

        @Override
        public int read() throws IOException {
            int b = in.read();
            if (b >= 0) {
                DbTraffic.countReceived(1);
            }
            return b;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            int n = in.read(buffer, offset, length);
            DbTraffic.countReceived(n);
            return n;
        }

        @Override
        public long skip(long n) throws IOException {
            long skipped = in.skip(n);
            DbTraffic.countReceived((int) Math.min(Integer.MAX_VALUE, skipped));
            return skipped;
        }
    }

    static final class CountingOutputStream extends FilterOutputStream {
        CountingOutputStream(OutputStream out) {
            super(out);
        }

        @Override
        public void write(int b) throws IOException {
            out.write(b);
            DbTraffic.countSent(1);
        }

        // FilterOutputStream would write byte by byte
        @Override
        public void write(byte[] buffer, int offset, int length) throws IOException {
            out.write(buffer, offset, length);
            DbTraffic.countSent(length);
        }
    }
}

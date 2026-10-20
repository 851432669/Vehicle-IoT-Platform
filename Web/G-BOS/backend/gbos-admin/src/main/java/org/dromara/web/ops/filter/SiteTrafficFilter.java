package org.dromara.web.ops.filter;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.dromara.web.ops.service.SiteTrafficService;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.*;

/** Counts bytes as they are written; never buffers/reads bodies or saves paths. */
@Component
public class SiteTrafficFilter extends OncePerRequestFilter {
    private final SiteTrafficService traffic;
    public SiteTrafficFilter(SiteTrafficService traffic) { this.traffic = traffic; }
    @Override protected boolean shouldNotFilter(HttpServletRequest request) {
        return request.getRequestURI().startsWith("/ops/") || request.getRequestURI().startsWith("/actuator/") || request.getRequestURI().startsWith("/resource/sse/");
    }
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        long start = System.nanoTime();
        CountingResponse wrapped = new CountingResponse(response);
        boolean failed = false;
        try { chain.doFilter(request, wrapped); }
        catch (IOException | ServletException | RuntimeException e) { failed = true; throw e; }
        finally { wrapped.flushWriter(); traffic.record(failed ? 500 : response.getStatus(), wrapped.count, System.nanoTime() - start); }
    }
    private static final class CountingResponse extends HttpServletResponseWrapper {
        private long count;
        private ServletOutputStream output;
        private PrintWriter writer;
        private CountingResponse(HttpServletResponse response) { super(response); }
        private void flushWriter() { if (writer != null) writer.flush(); }
        @Override public ServletOutputStream getOutputStream() throws IOException {
            if (writer != null) throw new IllegalStateException("Writer already acquired");
            return countedStream();
        }
        private ServletOutputStream countedStream() throws IOException {
            if (output == null) {
                ServletOutputStream delegate = super.getOutputStream();
                output = new ServletOutputStream() {
                    public boolean isReady() { return delegate.isReady(); }
                    public void setWriteListener(WriteListener listener) { delegate.setWriteListener(listener); }
                    public void write(int b) throws IOException { delegate.write(b); count++; }
                    public void write(byte[] b, int off, int len) throws IOException { delegate.write(b, off, len); count += len; }
                    public void flush() throws IOException { delegate.flush(); }
                    public void close() throws IOException { delegate.close(); }
                };
            }
            return output;
        }
        @Override public PrintWriter getWriter() throws IOException {
            if (writer == null) { if (output != null) throw new IllegalStateException("Stream already acquired"); writer = new PrintWriter(new OutputStreamWriter(countedStream(), getCharacterEncoding()), true); }
            return writer;
        }
        @Override public void flushBuffer() throws IOException { if (writer != null) writer.flush(); if (output != null) output.flush(); super.flushBuffer(); }
    }
}

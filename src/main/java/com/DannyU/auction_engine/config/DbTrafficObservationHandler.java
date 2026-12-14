package com.DannyU.auction_engine.config;

import com.DannyU.auction_engine.service.DbTraffic;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationHandler;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.server.observation.ServerRequestObservationContext;
import org.springframework.scheduling.support.ScheduledTaskObservationContext;
import org.springframework.stereotype.Component;
import org.springframework.util.ClassUtils;

import java.util.ArrayDeque;
import java.util.Deque;

// Credits the database bytes of each HTTP request and each @Scheduled job run to that request's route
// ("GET /api/items/{id}") or that job ("AuctionScheduler.closeExpiredAuctions"). Spring observes both already (that
// is where http.server.requests comes from): while an observation's scope is open on a thread, its tally is the
// current one there (DbTraffic), and when it stops the bytes are added to its source.
@Component
public class DbTrafficObservationHandler implements ObservationHandler<Observation.Context> {

    // the tally that was current before each open scope on this thread (scopes nest)
    private static final ThreadLocal<Deque<Object>> PREVIOUS = ThreadLocal.withInitial(ArrayDeque::new);
    private static final Object NONE = new Object();

    @Override
    public boolean supportsContext(Observation.Context context) {
        return context instanceof ServerRequestObservationContext || context instanceof ScheduledTaskObservationContext;
    }

    @Override
    public void onScopeOpened(Observation.Context context) {
        DbTraffic.Tally tally = context.computeIfAbsent(DbTraffic.Tally.class, key -> new DbTraffic.Tally());
        DbTraffic.Tally previous = DbTraffic.open(tally);
        PREVIOUS.get().push(previous == null ? NONE : previous);
    }

    @Override
    public void onScopeClosed(Observation.Context context) {
        Deque<Object> stack = PREVIOUS.get();
        Object previous = stack.isEmpty() ? NONE : stack.pop();
        DbTraffic.restore(previous == NONE ? null : (DbTraffic.Tally) previous);
    }

    @Override
    public void onScopeReset(Observation.Context context) {
        PREVIOUS.get().clear();
        DbTraffic.restore(null);
    }

    @Override
    public void onStop(Observation.Context context) {
        DbTraffic.Tally tally = context.get(DbTraffic.Tally.class);
        if (tally != null) {
            boolean visitor = context instanceof ServerRequestObservationContext;
            DbTraffic.record(source(context), tally, visitor);
        }
    }

    static String source(Observation.Context context) {
        if (context instanceof ScheduledTaskObservationContext task) {
            return ClassUtils.getUserClass(task.getTargetClass()).getSimpleName() + "." + task.getMethod().getName();
        }
        ServerRequestObservationContext request = (ServerRequestObservationContext) context;
        HttpServletRequest carrier = request.getCarrier();
        String pattern = request.getPathPattern();
        String method = carrier == null ? "?" : carrier.getMethod();
        if (pattern == null) {
            return method + " (adresa fara ruta)";
        }
        // the three image sizes share one route but differ a lot in size
        if (pattern.startsWith("/api/images/") && carrier != null && carrier.getParameter("size") != null) {
            return method + " " + pattern + "?size=" + ("thumb".equals(carrier.getParameter("size")) ? "thumb" : "medium");
        }
        return method + " " + pattern;
    }
}

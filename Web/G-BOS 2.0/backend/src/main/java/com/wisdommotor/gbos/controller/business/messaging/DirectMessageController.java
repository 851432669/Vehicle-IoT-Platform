package com.wisdommotor.gbos.controller.business.messaging;

import cn.dev33.satoken.annotation.SaCheckLogin;
import cn.dev33.satoken.annotation.SaCheckPermission;
import cn.dev33.satoken.stp.StpUtil;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.common.sse.core.SseEmitterManager;
import com.wisdommotor.gbos.domain.business.messaging.vo.DirectMessageViews.Contact;
import com.wisdommotor.gbos.domain.business.messaging.vo.DirectMessageViews.History;
import com.wisdommotor.gbos.domain.business.messaging.vo.DirectMessageViews.Message;
import com.wisdommotor.gbos.service.business.messaging.DirectMessageService;
import com.wisdommotor.gbos.service.business.report.ReportService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@SaCheckLogin
@RequestMapping("/gbos2/messages")
public class DirectMessageController {
    private final DirectMessageService messages;
    private final ReportService reports;
    private final ObjectProvider<SseEmitterManager> events;

    public record TextRequest(String clientKey, String text) {}
    public record ShareRequest(String clientKey, Map<String, String> filters) {}
    public record AgentShareRequest(String clientKey, String reply) {}
    public record ReadRequest(String through) {}

    public DirectMessageController(DirectMessageService messages, ReportService reports,
                                   ObjectProvider<SseEmitterManager> events) {
        this.messages = messages;
        this.reports = reports;
        this.events = events;
    }

    @GetMapping("/contacts")
    public R<List<Contact>> contacts(@RequestParam(defaultValue = "") String q) {
        return R.ok(messages.contacts(RequestIdentity.current(), q));
    }

    @GetMapping("/unread")
    public R<Integer> unread() {
        return R.ok(messages.unread(RequestIdentity.current()));
    }

    @GetMapping("/threads/{peer}")
    public R<History> history(@PathVariable long peer, @RequestParam(required = false) Long before) {
        return R.ok(messages.history(RequestIdentity.current(), peer, before));
    }

    @PostMapping("/threads/{peer}/read")
    public R<Void> markRead(@PathVariable long peer, @RequestBody ReadRequest body) {
        messages.markRead(RequestIdentity.current(), peer, Long.parseLong(body.through()));
        return R.ok();
    }

    @PostMapping("/threads/{peer}/text")
    public R<Message> text(@PathVariable long peer, @RequestBody TextRequest body) {
        return R.ok(messages.sendText(RequestIdentity.current(), peer, body.clientKey(), body.text()));
    }

    @PostMapping("/threads/{peer}/shares")
    @SaCheckPermission("gbos2:report:read")
    public R<Message> share(@PathVariable long peer, @RequestBody ShareRequest body) {
        var who = RequestIdentity.current();
        return R.ok(messages.sendReport(who, peer, body.clientKey(), reports.profileShareFilters(who, body.filters())));
    }

    /** 工作台服务端从发送者已保存的 Agent 会话取出答复后调用。 */
    @PostMapping("/threads/{peer}/agent-shares")
    public R<Message> shareAgent(@PathVariable long peer, @RequestBody AgentShareRequest body) {
        return R.ok(messages.sendAgentReply(RequestIdentity.current(), peer, body.clientKey(), body.reply()));
    }

    @GetMapping("/shared-reports/{id}")
    @SaCheckPermission("gbos2:report:read")
    public R<Map<String, Object>> openReport(@PathVariable long id) {
        var who = RequestIdentity.current();
        return R.ok(reports.sharedVehicleProfile(who, messages.reportFilters(who, id)));
    }

    @GetMapping(path = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<SseEmitter> events(@RequestParam UUID connection) {
        var who = RequestIdentity.current();
        messages.requireActive(who);
        var manager = events.getIfAvailable();
        if (manager == null) return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        String key = StpUtil.getTokenValue() + ":messages:" + connection;
        var emitter = manager.connect(who.userId(), key, 25_000L, 8);
        if (emitter == null) return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).build();
        return ResponseEntity.ok().header("X-Accel-Buffering", "no").body(emitter);
    }
}

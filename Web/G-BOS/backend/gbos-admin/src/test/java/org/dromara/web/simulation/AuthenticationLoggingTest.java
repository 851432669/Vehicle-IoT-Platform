package org.dromara.web.simulation;

import cn.dev33.satoken.exception.NotLoginException;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.dromara.common.satoken.handler.SaTokenExceptionHandler;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@Tag("dev")
class AuthenticationLoggingTest {
    @Test void failedTokenIsNotWrittenToLogsOrResponse() {
        String marker="private-test-token-marker";
        var exception=mock(NotLoginException.class);
        when(exception.getMessage()).thenReturn("token 无效："+marker);
        Logger logger=(Logger)LoggerFactory.getLogger(SaTokenExceptionHandler.class);
        ListAppender<ILoggingEvent> captured=new ListAppender<>();
        captured.start();logger.addAppender(captured);
        try {
            var result=new SaTokenExceptionHandler().handleNotLoginException(exception,new MockHttpServletRequest("GET","/system/user/getInfo"));
            assertEquals(401,result.getCode());
            assertFalse(result.getMsg().contains(marker));
            assertFalse(captured.list.isEmpty());
            assertTrue(captured.list.stream().noneMatch(event->event.getFormattedMessage().contains(marker)));
        } finally {logger.detachAppender(captured);captured.stop();}
    }
}

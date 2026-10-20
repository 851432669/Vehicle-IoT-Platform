package org.dromara.web.integration.n8n.security;

import org.dromara.common.satoken.utils.LoginHelper;
import org.springframework.stereotype.Component;

@Component
public class LoginN8nCallerContext implements N8nCallerContext {
    @Override
    public Caller current() {
        return new Caller(LoginHelper.getTenantId(), LoginHelper.getUserId(), LoginHelper.isSuperAdmin());
    }
}

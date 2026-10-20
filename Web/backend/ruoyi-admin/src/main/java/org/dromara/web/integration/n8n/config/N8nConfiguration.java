package org.dromara.web.integration.n8n.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(N8nProperties.class)
public class N8nConfiguration { }

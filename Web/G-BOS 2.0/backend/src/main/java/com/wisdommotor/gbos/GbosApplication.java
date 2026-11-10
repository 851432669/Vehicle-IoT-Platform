package com.wisdommotor.gbos;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.metrics.buffering.BufferingApplicationStartup;

/**
 * 启动程序
 *
 * @author Lion Li
 */

@SpringBootApplication
public class GbosApplication {

    /** 启动车联网接口服务，并保留 Spring 启动阶段的监控数据。 */
    public static void main(String[] args) {
        SpringApplication application = new SpringApplication(GbosApplication.class);
        application.setApplicationStartup(new BufferingApplicationStartup(2048));
        application.run(args);
        System.out.println("(♥◠‿◠)ﾉﾞ  G-BOS启动成功   ლ(´ڡ`ლ)ﾞ");
    }

}

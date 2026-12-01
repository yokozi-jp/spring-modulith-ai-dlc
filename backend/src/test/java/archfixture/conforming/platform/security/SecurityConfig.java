package archfixture.conforming.platform.security;

import org.springframework.context.annotation.Configuration;

/** 規約どおり：platform.security の設定の Bean を、platform の役割の名前の {@code *Config} にする。 */
@Configuration(proxyBeanMethods = false)
public class SecurityConfig {}

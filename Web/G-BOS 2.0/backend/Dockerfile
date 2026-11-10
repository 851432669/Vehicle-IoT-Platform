FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
RUN groupadd --system gbos && useradd --system --gid gbos gbos     && mkdir -p /app/logs /app/temp /app/data     && chown -R gbos:gbos /app
COPY --chown=gbos:gbos target/gbos-backend.jar /app/app.jar
USER gbos
ENV GBOS2_PORT=8082 JAVA_TOOL_OPTIONS="-Xms256m -Xmx640m -XX:+UseG1GC -XX:MaxDirectMemorySize=128m -XX:MaxMetaspaceSize=192m -XX:+ExitOnOutOfMemoryError -Xlog:gc*:stdout:time,level,tags"
EXPOSE 8082
ENTRYPOINT ["java","-jar","/app/app.jar"]

# Imaginea Docker a aplicatiei: interfata React + backend-ul Spring Boot intr-un singur serviciu.
# Se construieste in 3 etape, ca imaginea finala sa contina doar Java si aplicatia (fara Node si Maven).

# 1. Interfata React -> fisiere statice (HTML/CSS/JS)
FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2. Backend-ul Spring Boot, cu interfata inclusa in static/ (servita la aceeasi adresa ca API-ul)
FROM eclipse-temurin:21-jdk AS backend
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -q dependency:go-offline || true
COPY src src
COPY --from=frontend /app/frontend/dist src/main/resources/static
# Testele au nevoie de PostgreSQL, asa ca se ruleaza local, nu aici
RUN ./mvnw -q package -DskipTests

# 3. Imaginea finala: doar Java + aplicatia
FROM eclipse-temurin:21-jre-alpine
# Fonturi pentru pozele generate de server (datele demo deseneaza text cu Java2D)
RUN apk add --no-cache fontconfig ttf-dejavu
WORKDIR /app
COPY --from=backend /app/target/*.jar app.jar
# Java foloseste maxim 75% din memoria serverului (planul gratuit Render are 512 MB)
# Tuned for Render's free instance (512 MB, a fraction of one CPU). Outside the heap the JVM keeps ~120 MB of class
# metadata plus compiled code and thread stacks, so a 75% heap could push the container past 512 MB and get it killed.
#   MaxRAMPercentage=55     heap up to ~280 MB (the app uses ~110 MB after GC with the demo catalog)
#   UseSerialGC             no parallel GC threads and the smallest footprint; right for one slow core
#   TieredStopAtLevel=1     only the quick JIT: much less CPU while starting and less code cache
#   ReservedCodeCacheSize   enough for the C1-compiled code
#   Xss512k                 smaller thread stacks (Tomcat threads, schedulers)
#   ExitOnOutOfMemoryError  a clean restart by Render instead of a half-working process
ENV JAVA_OPTS="-XX:MaxRAMPercentage=55 -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:ReservedCodeCacheSize=64m -Xss512k -XX:+ExitOnOutOfMemoryError"
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar app.jar"]

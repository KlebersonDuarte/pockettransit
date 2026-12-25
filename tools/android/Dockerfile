FROM node:24-trixie-slim AS node

FROM rust:1.100.1-slim-trixie

ENV ANDROID_HOME=/opt/android
ENV ANDROID_NDK_HOME=$ANDROID_HOME/ndk/28.2.13676358 \
    JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64

RUN apt-get update \
 && apt-get install -y --no-install-recommends curl git openjdk-21-jdk-headless unzip \
 && rm -rf /var/lib/apt/lists/*

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

RUN curl -fsSo /tmp/tools.zip https://dl.google.com/android/repository/commandlinetools-linux-17093898_latest.zip \
 && echo "004febf4fc1c08a429c3a8bb9811ce5b48c69652  /tmp/tools.zip" | sha1sum -c \
 && unzip -q /tmp/tools.zip -d /tmp \
 && mkdir -p $ANDROID_HOME/cmdline-tools \
 && mv /tmp/cmdline-tools $ANDROID_HOME/cmdline-tools/latest \
 && rm /tmp/tools.zip

RUN sdk=$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager \
 && yes | $sdk --licenses > /dev/null \
 && $sdk "platform-tools" "platforms;android-37.0" "build-tools;37.0.0" \
      "cmake;3.22.1" "cmake;3.30.5" "ndk;28.2.13676358" > /dev/null

RUN rustup target add aarch64-linux-android x86_64-linux-android \
 && rustup component add clippy rustfmt \
 && cargo install cargo-ndk --version 4.1.2 --locked \
 && rm -rf /usr/local/cargo/registry

plugins {
    alias(libs.plugins.kotlinMultiplatform) apply false
    alias(libs.plugins.vanniktech.mavenPublish) apply false
}

allprojects {
    group = "me.znotchill.otdsocket"
    version = "1.0.0"
}

subprojects {
    pluginManager.withPlugin("org.jetbrains.kotlin.multiplatform") {
        apply(plugin = "com.vanniktech.maven.publish")
    }

    pluginManager.withPlugin("org.jetbrains.kotlin.jvm") {
        apply(plugin = "com.vanniktech.maven.publish")
    }

    pluginManager.withPlugin("maven-publish") {
        extensions.configure<PublishingExtension> {
            repositories {
                maven {
                    name = "znotchill"
                    url = uri("https://repo.znotchill.me/releases")

                    credentials {
                        username = rootProject.findProperty("zRepoUsername") as String?
                            ?: System.getenv("MAVEN_USER")
                        password = rootProject.findProperty("zRepoPassword") as String?
                            ?: System.getenv("MAVEN_PASS")
                    }
                }
            }
        }
    }
}

plugins {
    alias(libs.plugins.kotlinMultiplatform)
    alias(libs.plugins.kotlinxSerialization)
    alias(libs.plugins.ktor)
}

kotlin {
    linuxX64()

    sourceSets {
        commonMain.dependencies {
            implementation(project(":protocol"))
            implementation(libs.kotlinxSerializationJson)
            implementation(libs.ktor.client.cio)
            implementation(libs.ktor.client.websockets)
            implementation(libs.ktor.serialization.kotlinx.json)
            implementation(libs.ktor.network)
            implementation(libs.ktor.network.tls)
            implementation(libs.ktor.client.core)
        }
    }
}
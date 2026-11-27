
plugins {
    alias(libs.plugins.kotlinMultiplatform)
    alias(libs.plugins.kotlinxSerialization)
    alias(libs.plugins.ktor)
}

kotlin {
    linuxX64()

    sourceSets {
        commonMain.dependencies {
            implementation(libs.kotlinxSerializationJson)
        }
    }
}
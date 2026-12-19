# Keep JavascriptInterface bridge methods intact
-keepclassmembers class com.dipakbaria.solarstructure.MainActivity$WebAppInterface {
    @android.webkit.JavascriptInterface <methods>;
}

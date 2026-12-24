package app.vaultwoven.mobile

import android.app.*
import android.content.Context
import android.net.*
import android.os.Build
import android.util.Base64
import android.webkit.*
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.FileInputStream
import java.util.UUID
import kotlin.coroutines.resume

// Only expose the current, opted-in MediaStore entry. No path or URI comes from JavaScript.
internal object Source {
    private var input:FileInputStream?=null
    private var ticket=""
    @Synchronized fun open(c:Context,e:Entry):String {
        close()
        input=android.os.ParcelFileDescriptor.AutoCloseInputStream(c.contentResolver.openFileDescriptor(e.uri,"r")!!)
        ticket=UUID.randomUUID().toString()
        return ticket
    }
    @Synchronized fun close(){ticket="";input?.close();input=null}
    @JavascriptInterface @Synchronized fun read(token:String,offset:Long,length:Int):String {
        require(token==ticket && offset>=0 && length in 1..393216)
        val file=requireNotNull(input)
        file.channel.position(offset)
        val bytes=ByteArray(length)
        var count=0
        while(count<length){
            val n=file.read(bytes,count,length-count)
            check(n>0)
            count+=n
        }
        return Base64.encodeToString(bytes,Base64.NO_WRAP)
    }
}

private val serial=Mutex()
private suspend fun WebView.js(script:String):String = withContext(Dispatchers.Main){
    suspendCancellableCoroutine { continuation ->
        evaluateJavascript(script){if(continuation.isActive)continuation.resume(it.trim('"'))}
    }
}
private fun isolated(c:Context)=WebView(c).apply {
    settings.javaScriptEnabled=true
    settings.domStorageEnabled=true
    settings.allowFileAccess=false
    settings.allowContentAccess=false
    addJavascriptInterface(Source,"VWSource")
    webViewClient=object:WebViewClient(){
        override fun shouldOverrideUrlLoading(v:WebView,r:WebResourceRequest)=true
        override fun shouldInterceptRequest(v:WebView,r:WebResourceRequest):WebResourceResponse{
            val file=r.url.path?.removePrefix("/")?:""
            if(r.url.scheme=="https" && r.url.host=="localhost" &&
                file.matches(Regex("[a-zA-Z0-9_-]+[.](js|html|wasm)"))){
                val mime=when(file.substringAfterLast(".")) { "wasm" -> "application/wasm"; "js" -> "application/javascript"; else -> "text/html" }
                try{return WebResourceResponse(mime,if(mime=="application/wasm")null else "utf-8",c.assets.open("public/$file"))}catch(_:Exception){}
            }
            return WebResourceResponse("text/plain","utf-8",ByteArrayInputStream(byteArrayOf()))
        }
    }
    loadUrl("https://localhost/worker.html")
}
class GalleryWorker(private val c:Context,params:WorkerParameters):CoroutineWorker(c,params){
    private val prefs=c.prefs
    private val notifications=c.getSystemService(NotificationManager::class.java)
    private fun status(text:String){
        prefs.edit().putString("status",text).apply()
    }
    private fun notify(text:String){
        if(!notifications.areNotificationsEnabled())return
        notifications.createNotificationChannel(NotificationChannel("gallery","Gallery backup",NotificationManager.IMPORTANCE_LOW))
        val open=PendingIntent.getActivity(c,0,c.packageManager.getLaunchIntentForPackage(c.packageName),PendingIntent.FLAG_IMMUTABLE)
        val note=NotificationCompat.Builder(c,"gallery").setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("VaultWoven").setContentText(text).setContentIntent(open).setAutoCancel(true).setOnlyAlertOnce(true).build()
        if(Build.VERSION.SDK_INT<33 || c.has(android.Manifest.permission.POST_NOTIFICATIONS))notifications.notify(8,note)
    }
    override suspend fun doWork():Result = withContext(Dispatchers.IO){
        serial.withLock { perform() }
    }
    private suspend fun perform():Result{
        val config=prefs.getString("config","{}")!!
        val settings=JSONObject(config)
        if(!settings.optBoolean("enabled"))return Result.success()
        val key=settings.getString("key")
        val manager=c.getSystemService(ConnectivityManager::class.java)
        fun allowed()=config==prefs.getString("config","") && (!settings.optBoolean("wifi",true) ||
            manager.getNetworkCapabilities(manager.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)==true)
        if(!allowed()){status("Waiting for Wi-Fi");return Result.retry()}
        if(c.accessLevel()=="None"){status("Allow photo access in Settings");return Result.success()}
        var view:WebView?=null
        var owned=false
        var token=""
        try{
            val albums=settings.getJSONArray("albums").let { a -> (0 until a.length()).map{a.getString(it)}.toSet() }
            val rows=c.gallery().filter{included(albums,it.bucket,it.mime,settings.optBoolean("videos"))}
            val receipts=c.getSharedPreferences("receipts-$key",Context.MODE_PRIVATE)
            val pending=rows.filterNot{receipts.contains(it.fingerprint)}.sortedBy { receipts.getInt("attempts-"+it.fingerprint,0) }
            var done=rows.size-pending.size
            prefs.edit().putInt("done",done).putInt("total",rows.size).apply()
            if(pending.isEmpty()){status(if(rows.isEmpty())"No matching media" else "Up to date");return Result.success()}
            status("Connecting to Telegram")
            notify("Backing up • $done of ${rows.size}")
            val web=withContext(Dispatchers.Main){MainActivity.current.get() ?: isolated(c).also{owned=true}}
            view=web
            withTimeout(30000){while(web.js("typeof window.vwStart")!="function")delay(300)}
            for(e in pending){
                currentCoroutineContext().ensureActive()
                check(allowed())
                if(owned && MainActivity.current.get()!=null) throw IllegalStateException()
                val attempts="attempts-"+e.fingerprint
                receipts.edit().putInt(attempts,receipts.getInt(attempts,0)+1).apply()
                token=Source.open(c,e)
                val args=JSONObject().put("token",token).put("key",key).put("name",e.name).put("mime",e.mime)
                    .put("size",e.size).put("album",e.album).put("fingerprint",e.fingerprint)
                    .put("captured",e.captured).put("modified",e.modified)
                web.js("window.vwStart($args);true")
                withTimeout(480000){
                    while(true){
                        delay(500)
                        check(allowed())
                        val result=web.js("window.vwResult")
                        if(result=="$token:ok")break
                        check(result.startsWith("$token:") && result!="$token:failed")
                        status(result.substringAfter(':'))
                    }
                }
                Source.close()
                receipts.edit().remove(attempts).putBoolean(e.fingerprint,true).apply()
                done++
                prefs.edit().putInt("done",done).apply()
                notify("Backed up $done of ${rows.size}")
            }
            status("Up to date")
            return Result.success()
        }catch(t:Exception){
            if(t is CancellationException && t !is TimeoutCancellationException)throw t
            if(config==prefs.getString("config","")){
                val reason=if(allowed())"Interrupted • retry scheduled" else "Waiting for Wi-Fi"
                status(reason);notify(reason)
            }
            return Result.retry()
        }finally{
            Source.close()
            withContext(NonCancellable+Dispatchers.Main){
                view?.evaluateJavascript("window.vwCancel?.('$token')",null)
                if(owned)view?.destroy()
            }
        }
    }
}

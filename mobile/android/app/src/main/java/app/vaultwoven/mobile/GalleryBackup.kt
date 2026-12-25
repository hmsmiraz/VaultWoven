package app.vaultwoven.mobile

import android.Manifest.permission.*
import android.content.*
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build.VERSION.SDK_INT
import android.provider.MediaStore
import android.util.Base64
import androidx.work.*
import com.getcapacitor.*
import com.getcapacitor.annotation.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal val Context.prefs get() = getSharedPreferences("gallery", Context.MODE_PRIVATE)
internal fun Context.has(permission:String) = checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED
internal fun Context.accessLevel() = when {
    SDK_INT < 33 -> if(has(READ_EXTERNAL_STORAGE)) "All" else "None"
    has(READ_MEDIA_IMAGES) && has(READ_MEDIA_VIDEO) -> "All"
    SDK_INT>=34 && has(READ_MEDIA_VISUAL_USER_SELECTED) -> "Selected"
    has(READ_MEDIA_IMAGES) -> "Images"
    has(READ_MEDIA_VIDEO) -> "Videos"
    else -> "None"
}
internal fun included(albums:Set<String>,bucket:String,mime:String,videos:Boolean):Boolean =
    ("*" in albums || bucket in albums) && (mime.startsWith("image/") || (videos && mime.startsWith("video/")))

internal data class Entry(val uri:Uri,val bucket:String,val album:String,val name:String,
    val mime:String,val size:Long,val modified:Long,val captured:Long) {
    val fingerprint get() = "$uri-$size-$modified"
}
internal fun Context.gallery(): List<Entry> = buildList {
    val columns=arrayOf("_id","bucket_id","bucket_display_name","_display_name","mime_type","_size","date_modified","datetaken","volume_name")
    val filter="is_pending=0"+if(SDK_INT>=30)" AND is_trashed=0" else ""
    for(base in listOf(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,MediaStore.Video.Media.EXTERNAL_CONTENT_URI)){
        if(SDK_INT>=33 && accessLevel()!="Selected" && !has(if(base==MediaStore.Images.Media.EXTERNAL_CONTENT_URI) READ_MEDIA_IMAGES else READ_MEDIA_VIDEO)) continue
        contentResolver.query(base,columns,filter,null,"date_modified DESC")?.use { c ->
            while(c.moveToNext()){
                val size=c.getLong(5)
                if(size<=0)continue
                val id=c.getLong(0)
                fun safe(i:Int) = c.getString(i)?.replace('/','_')?.replace('\\','_')?.takeUnless{it.isBlank()||it=="."||it==".."} ?: "Media-$id"
                add(Entry(ContentUris.withAppendedId(base,id),c.getString(8)+":"+c.getString(1),safe(2),safe(3),
                    c.getString(4)?:continue,size,c.getLong(6)*1000,c.getLong(7)))
            }
        }
    }
}
internal fun Context.schedule(periodic:Boolean){
    val wm=WorkManager.getInstance(this)
    val constraints=Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED)
        .setRequiresBatteryNotLow(prefs.getBoolean("battery",true))
        .setRequiresCharging(prefs.getBoolean("charging",false)).build()
    if(periodic){
        wm.enqueueUniquePeriodicWork("gallery-check",ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<GalleryWorker>(15,TimeUnit.MINUTES).setConstraints(constraints).addTag("gallery").build())
    }
    wm.enqueueUniqueWork("gallery-now",ExistingWorkPolicy.REPLACE,
        OneTimeWorkRequestBuilder<GalleryWorker>().setConstraints(constraints).addTag("gallery").build())
}

@CapacitorPlugin(name="GalleryBackup",permissions=[
    Permission(alias="old",strings=[READ_EXTERNAL_STORAGE]),
    Permission(alias="media",strings=[READ_MEDIA_IMAGES,READ_MEDIA_VIDEO]),
    Permission(alias="limited",strings=[READ_MEDIA_IMAGES,READ_MEDIA_VIDEO,READ_MEDIA_VISUAL_USER_SELECTED]),
    Permission(alias="notify",strings=[POST_NOTIFICATIONS])
])
class GalleryBackup: Plugin() {
    private val prefs get()=context.prefs
    @PluginMethod fun appearance(call: PluginCall) {
        val dark = call.getBoolean("dark", true) ?: true
        activity.runOnUiThread {
            val window = activity.window
            val bars = androidx.core.view.WindowCompat.getInsetsController(window, window.decorView)
            bars.isAppearanceLightStatusBars = !dark
            bars.isAppearanceLightNavigationBars = !dark
            call.resolve()
        }
    }

    @PluginMethod fun status(call:PluginCall){
        val state=JSObject(prefs.getString("config","{}")!!)
        val manager=context.getSystemService(android.net.ConnectivityManager::class.java)
        val caps=manager.getNetworkCapabilities(manager.activeNetwork)
        state.put("online",caps?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET)==true)
        state.put("onWifi",caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)==true)
        state.put("access",context.accessLevel())
        state.put("notifications",SDK_INT<33 || context.has(POST_NOTIFICATIONS))
        state.put("status",prefs.getString("status","Off"))
        for(k in listOf("done","total"))state.put(k,prefs.getInt(k,0))
        call.resolve(state)
    }
    @PluginMethod fun access(call:PluginCall){
        requestPermissionForAlias(if(SDK_INT>=34)"limited" else if(SDK_INT>=33)"media" else "old",call,"requested")
    }
    @PluginMethod fun alerts(call:PluginCall){
        if(SDK_INT>=33)requestPermissionForAlias("notify",call,"requested") else status(call)
    }
    @PermissionCallback private fun requested(call:PluginCall)=status(call)
    @PluginMethod fun albums(call:PluginCall){
        try{
            val rows=JSONArray()
            for((id,items) in context.gallery().groupBy{it.bucket})
                rows.put(JSONObject().put("id",id).put("title",items.first().album).put("count",items.size))
            call.resolve(JSObject().put("rows",rows))
        }catch(_:Exception){call.reject("Check photo permissions in Android Settings.")}
    }
    @PluginMethod fun configure(call:PluginCall){
        if(context.accessLevel()=="None" || (call.getArray("albums")?.length()?:0)==0 ||
            call.getString("key")?.startsWith("tg:")!=true){call.reject("Choose an album first.");return}
        prefs.edit().putString("config",call.data.put("enabled",true).toString())
            .putBoolean("charging",call.getBoolean("charging",false)!!)
            .putBoolean("battery",call.getBoolean("battery",true)!!)
            .putString("status","Scheduled").apply()
        context.schedule(true)
        status(call)
    }
    @PluginMethod fun pause(call:PluginCall){
        context.getSystemService(android.app.NotificationManager::class.java).cancel(8)
        val config=JSONObject(prefs.getString("config","{}")!!)
        prefs.edit().putString("config",config.put("enabled",false).toString()).putString("status","Paused").apply()
        WorkManager.getInstance(context).cancelAllWorkByTag("gallery")
        status(call)
    }
    @PluginMethod fun scan(call:PluginCall){
        if(JSONObject(prefs.getString("config","{}")!!).optBoolean("enabled"))context.schedule(false)
        call.resolve()
    }
    @PluginMethod fun read(call:PluginCall){
        try{
            val data=Source.read(call.getString("token")!!,call.data.getLong("offset"),call.data.getInt("length"))
            call.resolve(JSObject().put("data",data))
        }catch(_:Exception){call.reject("Media unavailable")}
    }
    private var output:Uri?=null
    @PluginMethod fun save(call:PluginCall){
        val resolver=context.contentResolver
        try{
            if(call.data.getBoolean("first")){
                output?.let{resolver.delete(it,null,null)}
                output=resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                    put("_display_name",call.getString("name")!!.substringAfterLast('/').substringAfterLast('\\'))
                    put("mime_type","application/octet-stream")
                    put("is_pending",1)
                })
            }
            val uri=requireNotNull(output)
            resolver.openOutputStream(uri,"wa")!!.use{it.write(Base64.decode(call.getString("data"),Base64.NO_WRAP))}
            if(call.data.getBoolean("last")){
                resolver.update(uri,ContentValues().apply{put("is_pending",0)},null,null)
                output=null
            }
            call.resolve()
        }catch(_:Exception){
            output?.let{resolver.delete(it,null,null)}
            output=null
            call.reject("Download failed")
        }
    }
}

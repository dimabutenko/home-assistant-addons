(function(){var P="$http_x_ingress_path";
function ok(t){try{var s=t.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");var e=JSON.parse(atob(s)).exp;return typeof e==="number"&&e*1000>Date.now()+30000}catch(x){return false}}
function post(u,b){try{var r=new XMLHttpRequest();r.open("POST",P+u,false);r.setRequestHeader("Content-Type","application/json");r.withCredentials=true;r.send(b);if(r.status===200){var j=JSON.parse(r.responseText);if(j&&j.token)return j.token}}catch(x){}return null}
try{var t=localStorage.getItem("token");if(t&&ok(t))return;t=(t&&post("/api/v2/user/token/refresh",""))||post("/_autologin","{}");if(t)localStorage.setItem("token",t)}catch(x){}})();

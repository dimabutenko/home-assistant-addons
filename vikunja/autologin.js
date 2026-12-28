(function(){var P="$http_x_ingress_path";
function ok(t){try{var s=t.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");var e=JSON.parse(atob(s)).exp;return typeof e==="number"&&e*1000>Date.now()+30000}catch(x){return false}}
function send(m,u,a){try{var r=new XMLHttpRequest();r.open(m,P+u,false);r.setRequestHeader("Content-Type","application/json");if(a)r.setRequestHeader("Authorization","Bearer "+a);r.withCredentials=true;r.send(m==="POST"?"{}":null);if(r.status===200)return JSON.parse(r.responseText)}catch(x){}return null}
function token(u,a){var j=send("POST",u,a);return j&&j.token}
try{var t=localStorage.getItem("token");var w=send("GET","/_whoami");var u=w&&w.user;
if(t&&u&&localStorage.getItem("haUser")===u){if(ok(t))return;t=token("/api/v2/user/token/refresh")||token("/_autologin")}
else{if(t)send("POST","/api/v1/user/logout",t);localStorage.removeItem("token");t=token("/_autologin")}
if(t){localStorage.setItem("token",t);localStorage.setItem("haUser",u||"")}else localStorage.removeItem("token")}catch(x){}})();

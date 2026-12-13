/* Only the originating open dashboard can show or receive a call alert. */
self.addEventListener('message', event => {
  const client = event.source, data = event.data;
  if (!client || client.type !== 'window' || !data) return;
  const url = new URL(client.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/dash/')) return;
  if (data.type === 'close-call-alert') {
    event.waitUntil(self.registration.getNotifications({tag:data.tag}).then(items => {
      items.filter(item => item.data?.clientId === client.id).forEach(item => item.close());
    }));
  } else if (data.type === 'show-call-alert' && data.tag === 'ownlybiz-call-'+data.sid &&
             Date.now() < data.until && data.until <= Date.now()+90000) {
    event.waitUntil(self.registration.showNotification(data.title,{
      tag:data.tag,body:'Open your Ownlybiz dashboard to review the request.',silent:true,
      data:{clientId:client.id,sid:data.sid,owner:data.owner,until:data.until}
    }));
  }
});
self.addEventListener('notificationclick', event => {
  const data = event.notification.data;
  event.notification.close();
  if (!data || Date.now() >= data.until) return;
  event.waitUntil(self.clients.get(data.clientId).then(async client => {
    if (!client || !new URL(client.url).pathname.startsWith('/dash/')) return;
    // A tab can change accounts between showing the alert and clicking it.
    const channel = new MessageChannel();
    const current = await new Promise(resolve => {
      const timer = setTimeout(() => resolve(false),1500);
      channel.port1.onmessage = event => { clearTimeout(timer); resolve(event.data === true); };
      client.postMessage({type:'check-call-alert',sid:data.sid,owner:data.owner,until:data.until},[channel.port2]);
    });
    channel.port1.close();
    if (!current || Date.now() >= data.until) return;
    await client.focus();
    client.postMessage({type:'review-call-alert',sid:data.sid,owner:data.owner,until:data.until});
  }));
});

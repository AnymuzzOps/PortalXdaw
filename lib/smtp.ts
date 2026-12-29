import 'server-only'
import nodemailer from 'nodemailer'

export const from = 'notificaciones@xdaw.cl'

export function createSmtp() {
  return nodemailer.createTransport({
    host:'mail.xdaw.cl',port:587,secure:false,requireTLS:true,
    tls:{minVersion:'TLSv1.2',rejectUnauthorized:true,servername:'mail.xdaw.cl'},
    auth:{user:from,pass:process.env.SMTP_PASSWORD},
    connectionTimeout:6000,greetingTimeout:5000,socketTimeout:10000,
    disableFileAccess:true,disableUrlAccess:true,
  })
}

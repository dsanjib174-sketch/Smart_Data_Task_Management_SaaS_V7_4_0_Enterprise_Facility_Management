const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();

const smart = req => req.user?.role?.scope === 'SMART_DATA';
const managers = new Set(['CLIENT_ADMIN','CLIENT_MANAGER','MANAGER','DEPARTMENT_HEAD','SUPERVISOR']);
const canManage = req => smart(req) || managers.has(req.user?.role?.name || '');
const staffSecret = () => process.env.JWT_SECRET || 'change-me';

router.get('/manage', requireAuth, async (req,res)=>{
  if(!canManage(req)) return res.status(403).send('Access denied');
  const tenantId = smart(req) ? (req.query.tenantId || '') : req.user.tenantId;
  const tenants = smart(req) ? await prisma.tenant.findMany({orderBy:{companyName:'asc'}}) : [];
  const locations = tenantId ? await prisma.location.findMany({where:{tenantId},orderBy:[{floorName:'asc'},{locationName:'asc'}]}) : [];
  const staff = tenantId ? await prisma.serviceStaff.findMany({where:{tenantId},include:{assignments:{include:{location:true}}},orderBy:{name:'asc'}}) : [];
  res.render('facility/manage',{title:'Facility Workforce & QR Hub',tenants,tenantId,locations,staff,currentUser:req.user});
});

router.post('/staff', requireAuth, async (req,res)=>{
  if(!canManage(req)) return res.status(403).send('Access denied');
  const tenantId = smart(req) ? req.body.tenantId : req.user.tenantId;
  if(!tenantId || !req.body.employeeCode || !req.body.name || !req.body.pin) return res.status(400).send('Client, employee code, name and PIN are required.');
  const pinHash = await bcrypt.hash(String(req.body.pin),10);
  await prisma.serviceStaff.create({data:{tenantId,employeeCode:String(req.body.employeeCode).trim(),name:String(req.body.name).trim(),mobile:req.body.mobile||null,vendorName:req.body.vendorName||null,role:req.body.role||'HOUSEKEEPING',pinHash,createdById:req.user.id}});
  res.redirect(`/facility/manage${smart(req)?`?tenantId=${tenantId}`:''}`);
});

router.post('/assign', requireAuth, async (req,res)=>{
  if(!canManage(req)) return res.status(403).send('Access denied');
  const staff = await prisma.serviceStaff.findUnique({where:{id:req.body.serviceStaffId}});
  const location = await prisma.location.findUnique({where:{id:req.body.locationId}});
  if(!staff || !location || staff.tenantId!==location.tenantId) return res.status(400).send('Invalid staff/location selection.');
  if(!smart(req) && staff.tenantId!==req.user.tenantId) return res.status(403).send('Access denied');
  await prisma.locationStaffAssignment.upsert({where:{locationId_serviceStaffId:{locationId:location.id,serviceStaffId:staff.id}},update:{canChecklist:!!req.body.canChecklist,canComplaint:!!req.body.canComplaint,canInspection:!!req.body.canInspection},create:{tenantId:staff.tenantId,locationId:location.id,serviceStaffId:staff.id,canChecklist:!!req.body.canChecklist,canComplaint:!!req.body.canComplaint,canInspection:!!req.body.canInspection}});
  res.redirect(`/facility/manage${smart(req)?`?tenantId=${staff.tenantId}`:''}`);
});

router.get('/location/:id', async (req,res)=>{
  const location = await prisma.location.findUnique({where:{id:req.params.id},include:{tenant:true}});
  if(!location || location.status!=='ACTIVE') return res.status(404).send('Location not found');
  res.render('facility/hub',{title:'Location Hub',location,error:null});
});

router.post('/location/:id/login', async (req,res)=>{
  const location = await prisma.location.findUnique({where:{id:req.params.id},include:{tenant:true}});
  if(!location) return res.status(404).send('Location not found');
  const staff = await prisma.serviceStaff.findFirst({where:{tenantId:location.tenantId,employeeCode:String(req.body.employeeCode||'').trim(),status:'ACTIVE'},include:{assignments:{where:{locationId:location.id}}}});
  if(!staff || !(await bcrypt.compare(String(req.body.pin||''),staff.pinHash))) return res.status(401).render('facility/hub',{title:'Location Hub',location,error:'Invalid Employee ID or PIN.'});
  if(!staff.assignments.length) return res.status(403).render('facility/hub',{title:'Location Hub',location,error:'You are not assigned to this location.'});
  const token=jwt.sign({staffId:staff.id,locationId:location.id},staffSecret(),{expiresIn:'8h'});
  res.cookie('facility_staff',token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*60*60*1000});
  await prisma.serviceStaff.update({where:{id:staff.id},data:{lastLoginAt:new Date()}});
  res.redirect(`/facility/location/${location.id}/actions`);
});

async function staffContext(req,res,next){
  try{
    const d=jwt.verify(req.cookies.facility_staff,staffSecret());
    if(d.locationId!==req.params.id) throw new Error('Location mismatch');
    const assignment=await prisma.locationStaffAssignment.findUnique({where:{locationId_serviceStaffId:{locationId:d.locationId,serviceStaffId:d.staffId}},include:{location:{include:{tenant:true}},serviceStaff:true}});
    if(!assignment||assignment.serviceStaff.status!=='ACTIVE') throw new Error('Inactive');
    req.assignment=assignment; next();
  }catch(e){ return res.redirect(`/facility/location/${req.params.id}`); }
}

router.get('/location/:id/actions',staffContext,async(req,res)=>{
  const {location,serviceStaff}=req.assignment;
  const templates=await prisma.checklistTemplate.findMany({where:{locationId:location.id,isActive:true},include:{items:true}});
  res.render('facility/actions',{title:'Facility Actions',assignment:req.assignment,location,staff:serviceStaff,templates});
});

router.get('/location/:id/qr', requireAuth, async(req,res)=>{
  const location=await prisma.location.findUnique({where:{id:req.params.id}});
  if(!location || (!smart(req)&&location.tenantId!==req.user.tenantId)) return res.status(403).send('Access denied');
  const base=process.env.APP_URL||`${req.protocol}://${req.get('host')}`;
  const url=`${base}/facility/location/${location.id}`;
  const png=await QRCode.toBuffer(url,{width:700,margin:2});
  res.type('png').send(png);
});

module.exports=router;

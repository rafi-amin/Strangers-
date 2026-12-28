bool isAdult(DateTime birthdate, {DateTime? today}) {
  final date = today ?? DateTime.now();
  final cutoff = DateTime(date.year - 18, date.month, date.day);
  return !birthdate.isAfter(cutoff);
}
